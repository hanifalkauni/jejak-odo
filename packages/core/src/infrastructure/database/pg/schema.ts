import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    telegramChatId: bigint('telegram_chat_id', { mode: 'number' }),
    telegramUsername: text('telegram_username'),
    defaultVehicleId: uuid('default_vehicle_id').references(
      (): AnyPgColumn => vehicles.id,
      { onDelete: 'set null' },
    ),
    timezone: text('timezone').notNull().default('Asia/Jakarta'),
    currency: text('currency').notNull().default('IDR'),
    distanceUnit: text('distance_unit').notNull().default('KM'),
    reminderHour: integer('reminder_hour').notNull().default(8),
    anomalyMinKmpl: integer('anomaly_min_kmpl').notNull().default(8),
    anomalyMaxKmpl: integer('anomaly_max_kmpl').notNull().default(100),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_users_email_lower').on(sql`LOWER(${table.email})`),
    uniqueIndex('uq_users_telegram_chat_id')
      .on(table.telegramChatId)
      .where(sql`${table.telegramChatId} IS NOT NULL`),
    check('chk_users_reminder_hour', sql`${table.reminderHour} BETWEEN 0 AND 23`),
    check('chk_users_anomaly_min', sql`${table.anomalyMinKmpl} > 0`),
    check('chk_users_anomaly_max', sql`${table.anomalyMaxKmpl} > ${table.anomalyMinKmpl}`),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    userAgent: text('user_agent'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_refresh_tokens_user_id').on(table.userId),
    index('idx_refresh_tokens_expires_at').on(table.expiresAt),
  ],
);

export const vehicles = pgTable(
  'vehicles',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    brand: text('brand').notNull(),
    model: text('model').notNull(),
    year: integer('year').notNull(),
    plateNumber: text('plate_number'),
    type: text('type').notNull(),
    coolingType: text('cooling_type').notNull(),
    tankCapacity: numeric('tank_capacity', { precision: 6, scale: 2 }).notNull(),
    initialOdometer: integer('initial_odometer').notNull(),
    currentOdometer: integer('current_odometer').notNull(),
    odometerOffset: integer('odometer_offset').notNull().default(0),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_vehicles_user_archived').on(table.userId, table.isArchived),
    check('chk_vehicles_year', sql`${table.year} >= 1970`),
    check('chk_vehicles_type', sql`${table.type} IN ('MATIC', 'BEBEK', 'SPORT_MANUAL', 'ELECTRIC')`),
    check(
      'chk_vehicles_cooling_type',
      sql`${table.coolingType} IN ('AIR_COOLED', 'LIQUID_COOLED')`,
    ),
    check('chk_vehicles_tank_capacity', sql`${table.tankCapacity} > 0`),
    check('chk_vehicles_initial_odo', sql`${table.initialOdometer} >= 0`),
    check('chk_vehicles_current_odo', sql`${table.currentOdometer} >= 0`),
    check('chk_vehicles_offset', sql`${table.odometerOffset} >= 0`),
  ],
);

export const odometerResets = pgTable(
  'odometer_resets',
  {
    id: uuid('id').primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    previousOdometer: integer('previous_odometer').notNull(),
    newOdometer: integer('new_odometer').notNull(),
    offsetAdded: integer('offset_added').notNull(),
    resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_odometer_resets_vehicle_reset_at').on(table.vehicleId, table.resetAt),
    check('chk_odo_resets_prev', sql`${table.previousOdometer} >= 0`),
    check('chk_odo_resets_new', sql`${table.newOdometer} >= 0`),
    check('chk_odo_resets_offset', sql`${table.offsetAdded} >= 0`),
  ],
);

export const fuelLogs = pgTable(
  'fuel_logs',
  {
    id: uuid('id').primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    odometer: integer('odometer').notNull(),
    effectiveOdometer: integer('effective_odometer').notNull(),
    liters: numeric('liters', { precision: 6, scale: 2 }).notNull(),
    totalCost: integer('total_cost'),
    pricePerLiter: integer('price_per_liter'),
    fuelType: text('fuel_type'),
    isFull: boolean('is_full').notNull(),
    isReserveMarker: boolean('is_reserve_marker').notNull().default(false),
    missedPrevious: boolean('missed_previous').notNull().default(false),
    calculationStatus: text('calculation_status').notNull(),
    kmPerLiter: numeric('km_per_liter', { precision: 6, scale: 2 }),
    costPerKm: integer('cost_per_km'),
    resolvedByLogId: uuid('resolved_by_log_id').references(
      (): AnyPgColumn => fuelLogs.id,
      { onDelete: 'set null' },
    ),
    source: text('source').notNull(),
    notes: text('notes'),
    loggedAt: timestamp('logged_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_fuel_logs_chronological').on(
      table.vehicleId,
      table.loggedAt,
      table.effectiveOdometer,
      table.createdAt,
    ),
    index('idx_fuel_logs_resolved_by')
      .on(table.resolvedByLogId)
      .where(sql`${table.resolvedByLogId} IS NOT NULL`),
    check('chk_fuel_logs_odo', sql`${table.odometer} >= 0`),
    check('chk_fuel_logs_eff_odo', sql`${table.effectiveOdometer} >= 0`),
    check('chk_fuel_logs_liters', sql`${table.liters} > 0`),
    check(
      'chk_fuel_logs_total_cost',
      sql`${table.totalCost} IS NULL OR ${table.totalCost} >= 0`,
    ),
    check(
      'chk_fuel_logs_ppl',
      sql`${table.pricePerLiter} IS NULL OR ${table.pricePerLiter} > 0`,
    ),
    check(
      'chk_fuel_logs_status',
      sql`${table.calculationStatus} IN ('BASELINE', 'CALCULATED', 'ACCUMULATING', 'ESTIMATED', 'VOID_CHAIN')`,
    ),
    check('chk_fuel_logs_source', sql`${table.source} IN ('WEB', 'TELEGRAM')`),
  ],
);

export const maintenanceItems = pgTable(
  'maintenance_items',
  {
    id: uuid('id').primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    actionType: text('action_type').notNull(),
    currentOilBaseType: text('current_oil_base_type'),
    intervalKm: integer('interval_km'),
    intervalMonths: integer('interval_months'),
    intervalOilCycles: integer('interval_oil_cycles'),
    oilCyclesSinceLast: integer('oil_cycles_since_last').notNull().default(0),
    isCustomIntervalLocked: boolean('is_custom_interval_locked').notNull().default(false),
    warningKmOverride: integer('warning_km_override'),
    warningDaysOverride: integer('warning_days_override'),
    lastServiceOdo: integer('last_service_odo'),
    lastServiceDate: date('last_service_date'),
    nextDueOdo: integer('next_due_odo'),
    nextDueDate: date('next_due_date'),
    lastNotifiedStatus: text('last_notified_status'),
    lastNotifiedAt: timestamp('last_notified_at', { withTimezone: true }),
    isCustom: boolean('is_custom').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    snoozedUntil: timestamp('snoozed_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_maintenance_items_vehicle_active').on(table.vehicleId, table.isActive),
    check('chk_mi_category', sql`${table.category} IN ('OIL', 'PART', 'GENERAL')`),
    check('chk_mi_action_type', sql`${table.actionType} IN ('REPLACE', 'SERVICE')`),
    check(
      'chk_mi_oil_base',
      sql`${table.currentOilBaseType} IS NULL OR ${table.currentOilBaseType} IN ('MINERAL', 'SEMI_SYNTHETIC', 'FULL_SYNTHETIC', 'CUSTOM')`,
    ),
    check('chk_mi_interval_km', sql`${table.intervalKm} IS NULL OR ${table.intervalKm} > 0`),
    check(
      'chk_mi_interval_months',
      sql`${table.intervalMonths} IS NULL OR ${table.intervalMonths} > 0`,
    ),
    check(
      'chk_mi_interval_oil_cycles',
      sql`${table.intervalOilCycles} IS NULL OR ${table.intervalOilCycles} > 0`,
    ),
    check('chk_mi_oil_cycles_since', sql`${table.oilCyclesSinceLast} >= 0`),
    check(
      'chk_mi_warn_km',
      sql`${table.warningKmOverride} IS NULL OR ${table.warningKmOverride} > 0`,
    ),
    check(
      'chk_mi_warn_days',
      sql`${table.warningDaysOverride} IS NULL OR ${table.warningDaysOverride} > 0`,
    ),
    check(
      'chk_mi_last_odo',
      sql`${table.lastServiceOdo} IS NULL OR ${table.lastServiceOdo} >= 0`,
    ),
    check('chk_mi_next_odo', sql`${table.nextDueOdo} IS NULL OR ${table.nextDueOdo} >= 0`),
    check(
      'chk_mi_notified_status',
      sql`${table.lastNotifiedStatus} IS NULL OR ${table.lastNotifiedStatus} IN ('WARNING', 'DUE', 'OVERDUE')`,
    ),
  ],
);

export const serviceSessions = pgTable(
  'service_sessions',
  {
    id: uuid('id').primaryKey(),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    odometer: integer('odometer').notNull(),
    effectiveOdometer: integer('effective_odometer').notNull(),
    workshopName: text('workshop_name'),
    laborCost: integer('labor_cost').notNull().default(0),
    totalCost: integer('total_cost'),
    notes: text('notes'),
    servicedAt: timestamp('serviced_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_service_sessions_vehicle_date').on(table.vehicleId, table.servicedAt),
    check('chk_ss_odo', sql`${table.odometer} >= 0`),
    check('chk_ss_eff_odo', sql`${table.effectiveOdometer} >= 0`),
    check('chk_ss_labor', sql`${table.laborCost} >= 0`),
    check('chk_ss_total', sql`${table.totalCost} IS NULL OR ${table.totalCost} >= 0`),
  ],
);

export const maintenanceLogs = pgTable(
  'maintenance_logs',
  {
    id: uuid('id').primaryKey(),
    maintenanceItemId: uuid('maintenance_item_id')
      .notNull()
      .references(() => maintenanceItems.id, { onDelete: 'cascade' }),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    serviceSessionId: uuid('service_session_id').references(() => serviceSessions.id, {
      onDelete: 'set null',
    }),
    odometer: integer('odometer').notNull(),
    effectiveOdometer: integer('effective_odometer').notNull(),
    cost: integer('cost'),
    oilBaseType: text('oil_base_type'),
    brandOrSpec: text('brand_or_spec'),
    notes: text('notes'),
    source: text('source').notNull(),
    servicedAt: timestamp('serviced_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_maintenance_logs_item_date').on(
      table.maintenanceItemId,
      table.servicedAt,
      table.effectiveOdometer,
    ),
    index('idx_maintenance_logs_vehicle_date').on(table.vehicleId, table.servicedAt),
    check('chk_ml_odo', sql`${table.odometer} >= 0`),
    check('chk_ml_eff_odo', sql`${table.effectiveOdometer} >= 0`),
    check('chk_ml_cost', sql`${table.cost} IS NULL OR ${table.cost} >= 0`),
    check(
      'chk_ml_oil_base',
      sql`${table.oilBaseType} IS NULL OR ${table.oilBaseType} IN ('MINERAL', 'SEMI_SYNTHETIC', 'FULL_SYNTHETIC', 'CUSTOM')`,
    ),
    check('chk_ml_source', sql`${table.source} IN ('WEB', 'TELEGRAM')`),
  ],
);

export const telegramLinkTokens = pgTable(
  'telegram_link_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    shortCodeHash: text('short_code_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_telegram_link_tokens_user').on(table.userId),
    index('idx_telegram_link_tokens_expires').on(table.expiresAt),
  ],
);

export const telegramSessions = pgTable(
  'telegram_sessions',
  {
    telegramChatId: bigint('telegram_chat_id', { mode: 'number' }).primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: 'cascade' }),
    flowType: text('flow_type').notNull(),
    step: text('step').notNull(),
    payloadJson: jsonb('payload_json').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_telegram_sessions_expires').on(table.expiresAt),
    check(
      'chk_ts_flow_type',
      sql`${table.flowType} IN ('BENSIN', 'OLI', 'SERVIS', 'UNDO', 'UNLINK')`,
    ),
  ],
);

export const notificationLogs = pgTable(
  'notification_logs',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    vehicleId: uuid('vehicle_id')
      .notNull()
      .references(() => vehicles.id, { onDelete: 'cascade' }),
    maintenanceItemId: uuid('maintenance_item_id')
      .notNull()
      .references(() => maintenanceItems.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    statusSent: text('status_sent').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_notification_logs_user_sent').on(table.userId, table.sentAt),
    index('idx_notification_logs_item_sent').on(table.maintenanceItemId, table.sentAt),
    check('chk_nl_channel', sql`${table.channel} IN ('TELEGRAM', 'WEB')`),
    check('chk_nl_status', sql`${table.statusSent} IN ('WARNING', 'DUE', 'OVERDUE')`),
  ],
);

export const telegramProcessedUpdates = pgTable(
  'telegram_processed_updates',
  {
    updateId: bigint('update_id', { mode: 'number' }).primaryKey(),
    processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_telegram_processed_updates_at').on(table.processedAt)],
);

export const rateLimitBuckets = pgTable(
  'rate_limit_buckets',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('idx_rate_limit_buckets_reset_at').on(table.resetAt),
    check('chk_rate_limit_count', sql`${table.count} >= 0`),
  ],
);

export const schema = {
  users,
  refreshTokens,
  vehicles,
  odometerResets,
  fuelLogs,
  maintenanceItems,
  serviceSessions,
  maintenanceLogs,
  telegramLinkTokens,
  telegramSessions,
  notificationLogs,
  telegramProcessedUpdates,
  rateLimitBuckets,
};
