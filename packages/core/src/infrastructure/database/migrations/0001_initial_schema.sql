-- ============================================================================
-- JejakOdo Initial Schema (PostgreSQL) — Aligned with PRD v1.3
-- ============================================================================

CREATE TABLE users (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    telegram_chat_id BIGINT,
    telegram_username TEXT,
    default_vehicle_id UUID,
    timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
    currency TEXT NOT NULL DEFAULT 'IDR',
    distance_unit TEXT NOT NULL DEFAULT 'KM',
    reminder_hour INTEGER NOT NULL DEFAULT 8 CHECK (reminder_hour BETWEEN 0 AND 23),
    anomaly_min_kmpl INTEGER NOT NULL DEFAULT 8 CHECK (anomaly_min_kmpl > 0),
    anomaly_max_kmpl INTEGER NOT NULL DEFAULT 100 CHECK (anomaly_max_kmpl > anomaly_min_kmpl),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_users_email_lower ON users (LOWER(email));
CREATE UNIQUE INDEX uq_users_telegram_chat_id
    ON users (telegram_chat_id) WHERE telegram_chat_id IS NOT NULL;

CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens (user_id);
CREATE INDEX idx_refresh_tokens_expires_at ON refresh_tokens (expires_at);

CREATE TABLE vehicles (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    brand TEXT NOT NULL,
    model TEXT NOT NULL,
    year INTEGER NOT NULL CHECK (year >= 1970),
    plate_number TEXT,
    type TEXT NOT NULL CHECK (type IN ('MATIC', 'BEBEK', 'SPORT_MANUAL', 'ELECTRIC')),
    cooling_type TEXT NOT NULL CHECK (cooling_type IN ('AIR_COOLED', 'LIQUID_COOLED')),
    tank_capacity NUMERIC(6, 2) NOT NULL CHECK (tank_capacity > 0),
    initial_odometer INTEGER NOT NULL CHECK (initial_odometer >= 0),
    current_odometer INTEGER NOT NULL CHECK (current_odometer >= 0),
    odometer_offset INTEGER NOT NULL DEFAULT 0 CHECK (odometer_offset >= 0),
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Menyelesaikan relasi melingkar users.default_vehicle_id <-> vehicles.user_id
ALTER TABLE users
    ADD CONSTRAINT fk_users_default_vehicle
    FOREIGN KEY (default_vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL;

CREATE INDEX idx_vehicles_user_archived ON vehicles (user_id, is_archived);

CREATE TABLE odometer_resets (
    id UUID PRIMARY KEY,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    previous_odometer INTEGER NOT NULL CHECK (previous_odometer >= 0),
    new_odometer INTEGER NOT NULL CHECK (new_odometer >= 0),
    offset_added INTEGER NOT NULL CHECK (offset_added >= 0),
    reset_at TIMESTAMPTZ NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_odometer_resets_vehicle_reset_at ON odometer_resets (vehicle_id, reset_at);

CREATE TABLE fuel_logs (
    id UUID PRIMARY KEY,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    odometer INTEGER NOT NULL CHECK (odometer >= 0),
    effective_odometer INTEGER NOT NULL CHECK (effective_odometer >= 0),
    liters NUMERIC(6, 2) NOT NULL CHECK (liters > 0),
    total_cost INTEGER CHECK (total_cost IS NULL OR total_cost >= 0),
    price_per_liter INTEGER CHECK (price_per_liter IS NULL OR price_per_liter > 0),
    fuel_type TEXT,
    is_full BOOLEAN NOT NULL,
    is_reserve_marker BOOLEAN NOT NULL DEFAULT FALSE,
    missed_previous BOOLEAN NOT NULL DEFAULT FALSE,
    calculation_status TEXT NOT NULL CHECK (
        calculation_status IN ('BASELINE', 'CALCULATED', 'ACCUMULATING', 'ESTIMATED', 'VOID_CHAIN')
    ),
    km_per_liter NUMERIC(6, 2),
    cost_per_km INTEGER,
    resolved_by_log_id UUID REFERENCES fuel_logs(id) ON DELETE SET NULL,
    source TEXT NOT NULL CHECK (source IN ('WEB', 'TELEGRAM')),
    notes TEXT,
    logged_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Mendukung tie-breaker kronologis: logged_at ASC, effective_odometer ASC, created_at ASC
CREATE INDEX idx_fuel_logs_chronological
    ON fuel_logs (vehicle_id, logged_at, effective_odometer, created_at);
CREATE INDEX idx_fuel_logs_resolved_by
    ON fuel_logs (resolved_by_log_id) WHERE resolved_by_log_id IS NOT NULL;

CREATE TABLE maintenance_items (
    id UUID PRIMARY KEY,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('OIL', 'PART', 'GENERAL')),
    action_type TEXT NOT NULL CHECK (action_type IN ('REPLACE', 'SERVICE')),
    current_oil_base_type TEXT CHECK (
        current_oil_base_type IS NULL OR
        current_oil_base_type IN ('MINERAL', 'SEMI_SYNTHETIC', 'FULL_SYNTHETIC', 'CUSTOM')
    ),
    interval_km INTEGER CHECK (interval_km IS NULL OR interval_km > 0),
    interval_months INTEGER CHECK (interval_months IS NULL OR interval_months > 0),
    interval_oil_cycles INTEGER CHECK (interval_oil_cycles IS NULL OR interval_oil_cycles > 0),
    oil_cycles_since_last INTEGER NOT NULL DEFAULT 0 CHECK (oil_cycles_since_last >= 0),
    is_custom_interval_locked BOOLEAN NOT NULL DEFAULT FALSE,
    warning_km_override INTEGER CHECK (warning_km_override IS NULL OR warning_km_override > 0),
    warning_days_override INTEGER CHECK (warning_days_override IS NULL OR warning_days_override > 0),
    last_service_odo INTEGER CHECK (last_service_odo IS NULL OR last_service_odo >= 0),
    last_service_date DATE,
    next_due_odo INTEGER CHECK (next_due_odo IS NULL OR next_due_odo >= 0),
    next_due_date DATE,
    last_notified_status TEXT CHECK (
        last_notified_status IS NULL OR
        last_notified_status IN ('WARNING', 'DUE', 'OVERDUE')
    ),
    last_notified_at TIMESTAMPTZ,
    is_custom BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    snoozed_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_maintenance_items_vehicle_active ON maintenance_items (vehicle_id, is_active);

CREATE TABLE service_sessions (
    id UUID PRIMARY KEY,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    odometer INTEGER NOT NULL CHECK (odometer >= 0),
    effective_odometer INTEGER NOT NULL CHECK (effective_odometer >= 0),
    workshop_name TEXT,
    labor_cost INTEGER NOT NULL DEFAULT 0 CHECK (labor_cost >= 0),
    total_cost INTEGER CHECK (total_cost IS NULL OR total_cost >= 0),
    notes TEXT,
    serviced_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_service_sessions_vehicle_date ON service_sessions (vehicle_id, serviced_at);

CREATE TABLE maintenance_logs (
    id UUID PRIMARY KEY,
    maintenance_item_id UUID NOT NULL REFERENCES maintenance_items(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    service_session_id UUID REFERENCES service_sessions(id) ON DELETE SET NULL,
    odometer INTEGER NOT NULL CHECK (odometer >= 0),
    effective_odometer INTEGER NOT NULL CHECK (effective_odometer >= 0),
    cost INTEGER CHECK (cost IS NULL OR cost >= 0),
    oil_base_type TEXT CHECK (
        oil_base_type IS NULL OR
        oil_base_type IN ('MINERAL', 'SEMI_SYNTHETIC', 'FULL_SYNTHETIC', 'CUSTOM')
    ),
    brand_or_spec TEXT,
    notes TEXT,
    source TEXT NOT NULL CHECK (source IN ('WEB', 'TELEGRAM')),
    serviced_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_maintenance_logs_item_date
    ON maintenance_logs (maintenance_item_id, serviced_at, effective_odometer);
CREATE INDEX idx_maintenance_logs_vehicle_date
    ON maintenance_logs (vehicle_id, serviced_at);

CREATE TABLE telegram_link_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    short_code_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_telegram_link_tokens_user ON telegram_link_tokens (user_id);
CREATE INDEX idx_telegram_link_tokens_expires ON telegram_link_tokens (expires_at);

CREATE TABLE telegram_sessions (
    telegram_chat_id BIGINT PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    flow_type TEXT NOT NULL CHECK (flow_type IN ('BENSIN', 'OLI', 'SERVIS', 'UNDO', 'UNLINK')),
    step TEXT NOT NULL,
    payload_json JSONB NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_telegram_sessions_expires ON telegram_sessions (expires_at);

CREATE TABLE notification_logs (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    maintenance_item_id UUID NOT NULL REFERENCES maintenance_items(id) ON DELETE CASCADE,
    channel TEXT NOT NULL CHECK (channel IN ('TELEGRAM', 'WEB')),
    status_sent TEXT NOT NULL CHECK (status_sent IN ('WARNING', 'DUE', 'OVERDUE')),
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notification_logs_user_sent ON notification_logs (user_id, sent_at);
CREATE INDEX idx_notification_logs_item_sent ON notification_logs (maintenance_item_id, sent_at);

CREATE TABLE telegram_processed_updates (
    update_id BIGINT PRIMARY KEY,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_telegram_processed_updates_at ON telegram_processed_updates (processed_at);

CREATE TABLE rate_limit_buckets (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL CHECK (count >= 0),
    reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_rate_limit_buckets_reset_at ON rate_limit_buckets (reset_at);
