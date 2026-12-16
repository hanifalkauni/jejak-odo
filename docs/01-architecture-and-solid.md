# 01. Architecture & SOLID Design Blueprint

Dokumen ini menjelaskan struktur monorepo `pnpm` untuk deployment **Unified Next.js di Vercel**, batas antar-layer (*Clean Architecture / Dependency Rule*), pemetaan 5 prinsip **SOLID** ke interface TypeScript, pola *Composition Root* yang aman di lingkungan serverless, dan konvensi runtime Vercel.

---

## 1. Diagram Arsitektur & Dependency Rule

Prinsip utama: **ketergantungan selalu mengarah ke dalam (ke arah Domain)**. Lapisan *Core Domain* di `packages/core/src/domain/` sama sekali tidak mengimpor `next`, `drizzle-orm`, `pg`, maupun `grammy`.

```mermaid
flowchart TB
    subgraph Delivery["Delivery / Interfaces Layer (apps/web)"]
        WEB["Web UI (Next.js App Router & Client)"]
        HTTP["Next.js Route Handlers (/api/v1/*)"]
        TG["Telegram Webhook Route (/api/webhooks/telegram + grammY)"]
        CRON["Cron Route Handlers (/api/cron/*)"]
    end

    subgraph App["Application Layer (packages/core/src/application)"]
        UC["Use Cases (RecordFuelLog, MutateFuelLog, RecordOilChange, SwitchVehicle, LinkTelegram)"]
        BUS["IDomainEventBus (FuelLogRecorded, FuelLogMutated, ServiceLogRecorded)"]
        UOW["IUnitOfWork (PostgreSQL Transaction & Row Lock)"]
    end

    subgraph Domain["Core Domain Layer (packages/core/src/domain - Pure TS)"]
        ENT["Entities & Value Objects (Vehicle, FuelLog, MaintenanceItem, Odometer)"]
        CALC["FuelChainRecalculator & IFuelCalculationStrategy"]
        EVAL["MaintenanceEvaluator & IReminderPolicy"]
        VAL["Domain Validators & OdometerTracker"]
        PORTS["Repository, RateLimiter & Channel Ports (Interfaces)"]
    end

    subgraph Infra["Infrastructure Layer (packages/core/src/infrastructure)"]
        DB["Drizzle PostgreSQL Repositories + PgUnitOfWork (FOR UPDATE)"]
        CRYPTO["Argon2id Hasher, JWT Service, UUIDv7 Generator, RateLimiter"]
        NOTIF["TelegramNotifier, WebInAppNotifier"]
    end

    WEB -->|"Same-Origin HTTPS JSON"| HTTP
    HTTP --> UC
    TG --> UC
    CRON --> UC
    UC --> UOW
    UC --> BUS
    UC --> CALC
    UC --> EVAL
    UC --> VAL
    UC --> PORTS
    BUS -->|"Event Handlers"| CALC
    BUS -->|"Event Handlers"| EVAL
    BUS -->|"Event Handlers"| NOTIF
    DB -.->|"implements"| PORTS
    DB -.->|"implements"| UOW
    NOTIF -.->|"implements"| PORTS
    CRYPTO -.->|"implements"| PORTS
```

---

## 2. Struktur Folder Monorepo (`pnpm` Workspaces)

```text
jejakodo/
├── package.json
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── vercel.json                           # Konfigurasi monorepo build & opsional Vercel Cron (Pro)
├── prd.md
├── docs/
│   ├── README.md
│   ├── 01-architecture-and-solid.md
│   ├── 02-database-schema.md
│   ├── 03-api-contract.md
│   ├── 04-telegram-bot-and-algorithms.md
│   └── 05-implementation-phases.md
│
├── packages/
│   ├── shared/                           # Kontrak bersama Web & Core (Zod, Enums, Error Codes, DTO)
│   │   ├── package.json
│   │   └── src/
│   │       ├── enums.ts                  # VehicleType, CoolingType, FuelStatus, HealthStatus, OilBaseType
│   │       ├── errors.ts                 # ErrorCodes & AppErrorPayload
│   │       ├── schemas/
│   │       │   ├── auth.schema.ts
│   │       │   ├── vehicle.schema.ts
│   │       │   ├── fuel-log.schema.ts
│   │       │   └── maintenance.schema.ts
│   │       └── index.ts
│   │
│   └── core/                             # Backend Modular Monolith (Clean Architecture, framework-agnostic)
│       ├── package.json
│       └── src/
│           ├── domain/                   # 100% Pure TypeScript (NO next / drizzle / pg / grammy imports)
│           │   ├── entities/
│           │   │   ├── user.entity.ts
│           │   │   ├── vehicle.entity.ts
│           │   │   ├── fuel-log.entity.ts
│           │   │   └── maintenance.entity.ts
│           │   ├── services/
│           │   │   ├── odometer-tracker.ts
│           │   │   ├── fuel-chain-recalculator.ts
│           │   │   ├── maintenance-evaluator.ts
│           │   │   └── vehicle-seeder.ts
│           │   ├── strategies/
│           │   │   ├── fuel-calculation.strategy.ts
│           │   │   └── reminder-policy.strategy.ts
│           │   ├── events/
│           │   │   └── domain-events.ts
│           │   └── ports/                # Abstraksi (Repository, UoW, Notification, RateLimiter, Crypto)
│           │       ├── repositories.port.ts
│           │       ├── unit-of-work.port.ts
│           │       ├── notification.port.ts
│           │       ├── rate-limiter.port.ts
│           │       └── security.port.ts
│           │
│           ├── application/              # Use Cases & Event Handlers (orkestrasi)
│           │   ├── auth/
│           │   ├── vehicles/
│           │   ├── fuel/
│           │   │   ├── record-fuel-log.usecase.ts
│           │   │   ├── mutate-fuel-log.usecase.ts
│           │   │   └── get-fuel-analytics.usecase.ts
│           │   ├── maintenance/
│           │   │   ├── record-maintenance-log.usecase.ts
│           │   │   ├── delete-maintenance-log.usecase.ts
│           │   │   └── evaluate-reminders.usecase.ts
│           │   └── telegram/
│           │       ├── link-telegram.usecase.ts
│           │       └── handle-telegram-command.usecase.ts
│           │
│           ├── infrastructure/           # Implementasi konkret (Drizzle/PG, Argon2, grammY)
│           │   ├── database/
│           │   │   ├── pg/
│           │   │   │   ├── client.ts     # @neondatabase/serverless WebSocket Pool + drizzle-orm/neon-serverless
│           │   │   │   ├── schema.ts     # Drizzle PG table definitions
│           │   │   │   ├── unit-of-work.ts # PgUnitOfWork + SELECT ... FOR UPDATE
│           │   │   │   └── repositories/
│           │   │   └── migrations/
│           │   ├── security/
│           │   │   ├── argon2-hasher.ts
│           │   │   ├── jwt-token.service.ts
│           │   │   └── rate-limiter.ts   # Serverless rate limiter (PG / Upstash)
│           │   ├── notifications/
│           │   │   ├── alert-dispatcher.ts
│           │   │   ├── telegram.notifier.ts
│           │   │   └── web-in-app.notifier.ts
│           │   ├── events/
│           │   │   └── in-memory-event-bus.ts
│           │   └── telegram/
│           │       ├── command-parser.ts # TelegramCommandParser (murni parsing teks → DTO)
│           │       ├── callback-router.ts
│           │       └── formatters/       # Format pesan & inline keyboards
│           │
│           └── bootstrap/
│               ├── env.ts                # Validasi .env via Zod
│               └── container.ts          # Composition Root (getContainer() cached singleton)
│
└── apps/
    └── web/                              # Unified Next.js App (UI + Route Handlers Vercel)
        ├── package.json
        ├── next.config.ts                # transpilePackages: ['@jejakodo/shared', '@jejakodo/core']
        └── src/
            ├── app/
            │   ├── (auth)/               # /login, /register
            │   ├── (app)/                # Protected layout (vehicle switcher, nav)
            │   │   ├── onboarding/
            │   │   ├── dashboard/
            │   │   ├── fuel-logs/
            │   │   ├── maintenance/
            │   │   ├── analytics/
            │   │   ├── garage/
            │   │   └── settings/
            │   ├── api/
            │   │   ├── v1/               # REST Route Handlers (runtime = 'nodejs')
            │   │   │   ├── health/route.ts
            │   │   │   ├── auth/...
            │   │   │   ├── me/...
            │   │   │   └── vehicles/...
            │   │   ├── webhooks/
            │   │   │   └── telegram/route.ts
            │   │   └── cron/
            │   │       ├── reminders/route.ts
            │   │       └── cleanup/route.ts
            │   └── layout.tsx
            ├── server/                   # Thin HTTP helpers (auth-guard, error-mapper, telegram bot bridge)
            ├── components/               # UI primitives (shadcn/ui) & shared widgets
            ├── features/                 # Feature-based modules (hooks TanStack Query & forms)
            └── lib/
                ├── api-client.ts         # Same-origin fetch wrapper + silent token refresh
                └── formatters.ts         # Format IDR, KM, Liter lokal Indonesia
```

---

## 3. Implementasi Prinsip SOLID (Blueprint TypeScript)

### 3.1. Single Responsibility Principle (SRP)

Setiap kelas domain dan *use case* memiliki satu tanggung jawab tunggal:

| Komponen | Alasan Berubah Tunggal |
| --- | --- |
| `RecordFuelLogUseCase` | Orkestrasi pencatatan log BBM baru (validasi, simpan, picu rekalkulasi, kembalikan ringkasan + peringatan) |
| `FuelChainRecalculator` | Menyusun rantai kronologis `fuel_logs` dan menghitung ulang `calculation_status`, `km_per_liter`, dan `cost_per_km` |
| `OdometerTracker` | Validasi aturan monotonik odometer, perhitungan `effective_odometer`, dan sinkronisasi `vehicles.current_odometer` |
| `MaintenanceEvaluator` | Evaluasi sisa KM, hari, dan siklus oli menjadi status `UNINITIALIZED \| OK \| WARNING \| DUE \| OVERDUE` |
| `TelegramCommandParser` | Parsing argumen teks mentah `/bensin ...` menjadi `ParsedFuelCommandDTO` tanpa menyentuh database atau logika servis |

### 3.2. Open/Closed Principle (OCP)

Ekstensi metode hitung BBM dan kebijakan pengingat dilakukan dengan menambah implementasi strategi baru tanpa memodifikasi `FuelChainRecalculator` atau `MaintenanceEvaluator`.

```typescript
// domain/strategies/fuel-calculation.strategy.ts
export interface FuelCalculationContext {
  readonly currentLog: FuelLogRecord;
  readonly chainFromLastAnchor: ReadonlyArray<FuelLogRecord>; // urut kronologis ASC
  readonly anomalyMinKmpl: number;
  readonly anomalyMaxKmpl: number;
}

export interface FuelCalculationOutput {
  readonly status: 'BASELINE' | 'CALCULATED' | 'ACCUMULATING' | 'ESTIMATED' | 'VOID_CHAIN';
  readonly kmPerLiter: number | null;
  readonly costPerKm: number | null;
  readonly resolvedPendingLogIds: ReadonlyArray<string>;
  readonly voidedPendingLogIds: ReadonlyArray<string>;
  readonly isAnomaly: boolean;
}

export interface IFuelCalculationStrategy {
  readonly name: string;
  supports(context: FuelCalculationContext): boolean;
  calculate(context: FuelCalculationContext): FuelCalculationOutput;
}
```

Implementasi yang didaftarkan berurutan di `container.ts`:
1. `MissedFillupStrategy` (prioritas tertinggi bila `missed_previous = true`).
2. `FullToFullStrategy` (`FULL` → `FULL`).
3. `CumulativePartialStrategy` (`FULL` → `PARTIAL*` → `FULL`, termasuk *cold-start partial* → `VOID_CHAIN`).
4. `ReserveToReserveStrategy` (`ESTIMATED`, Phase 2).
5. `EvEfficiencyStrategy` ($\text{Wh/km}$, Phase 3).

Demikian pula untuk kebijakan pengingat:

```typescript
// domain/strategies/reminder-policy.strategy.ts
export interface ReminderEvaluationInput {
  readonly item: MaintenanceItemRecord;
  readonly effectiveCurrentOdo: number;
  readonly todayDate: string; // YYYY-MM-DD (sesuai timezone user)
  readonly nowUtc: Date;
  readonly oilItemStatus?: HealthStatus;
}

export interface ReminderEvaluationResult {
  readonly status: HealthStatus; // UNINITIALIZED | OK | WARNING | DUE | OVERDUE
  readonly kmRemaining: number | null;
  readonly daysRemaining: number | null;
  readonly isSnoozed: boolean;
}

export interface IReminderPolicy {
  supports(item: MaintenanceItemRecord): boolean;
  evaluate(input: ReminderEvaluationInput): ReminderEvaluationResult;
}
// Implementasi: DistancePolicy, TimePolicy, OilCyclePolicy, HybridPolicy
```

### 3.3. Liskov Substitution Principle (LSP)

`AlertDispatcher` memanggil semua kanal notifikasi secara polimorfik tanpa pernah mengecek `instanceof`:

```typescript
// domain/ports/notification.port.ts
export interface AlertItemSummary {
  readonly maintenanceItemId: string;
  readonly itemName: string;
  readonly status: 'WARNING' | 'DUE' | 'OVERDUE';
  readonly kmRemaining: number | null;
  readonly daysRemaining: number | null;
  readonly nextDueOdo: number | null;
  readonly nextDueDate: string | null;
}

export interface AlertPayload {
  readonly userId: string;
  readonly vehicleId: string;
  readonly vehicleName: string;
  readonly items: ReadonlyArray<AlertItemSummary>;
}

export interface INotificationChannel {
  readonly channelName: 'TELEGRAM' | 'WEB' | 'EMAIL';
  canDeliverTo(user: UserRecord): boolean;
  send(user: UserRecord, payload: AlertPayload): Promise<void>;
}
```

### 3.4. Interface Segregation Principle (ISP)

Interface dipisah menurut peran konsumen agar modul analitik tidak mendapat akses mutasi odometer:

```typescript
// domain/ports/repositories.port.ts (kutipan ISP)
export interface IOdometerReader {
  getOdometerSnapshot(vehicleId: string): Promise<{
    initialOdometer: number;
    currentOdometer: number;
    odometerOffset: number;
    effectiveCurrentOdo: number;
  }>;
}

export interface IOdometerUpdater {
  updateCurrentOdometer(vehicleId: string, displayOdo: number): Promise<void>;
}

export interface ITrackableItem {
  readonly id: string;
  readonly name: string;
  readonly intervalKm: number | null;
  readonly intervalMonths: number | null;
  readonly lastServiceOdo: number | null;
  readonly lastServiceDate: string | null;
}

export interface IResettableServiceItem {
  markServiced(params: {
    effectiveOdo: number;
    servicedDate: string;
    oilBaseType?: OilBaseType | null;
  }): void;
}
```

### 3.5. Dependency Inversion Principle (DIP)

Seluruh abstraksi repositori, unit of work, rate limiter, dan event bus didefinisikan di `domain/ports/`:

```typescript
// domain/ports/unit-of-work.port.ts
export interface TransactionalRepositories {
  users: IUserRepository;
  vehicles: IVehicleRepository;
  odometerResets: IOdometerResetRepository;
  fuelLogs: IFuelLogRepository;
  maintenanceItems: IMaintenanceRepository;
  notifications: INotificationRepository;
  telegram: ITelegramRepository;
}

export interface IUnitOfWork {
  /**
   * Menjalankan callback dalam transaksi SQL atomik.
   * Jika lockVehicleId diberikan, PgUnitOfWork mengeksekusi
   * `SELECT id FROM vehicles WHERE id = $1 FOR UPDATE` sebelum mutasi,
   * menjamin eksekusi serial lintas serverless container di Vercel.
   */
  runInTransaction<T>(
    work: (repos: TransactionalRepositories) => Promise<T>,
    options?: { lockVehicleId?: string },
  ): Promise<T>;
}
```

```typescript
// domain/events/domain-events.ts
export type DomainEvent =
  | { type: 'FuelLogRecorded'; vehicleId: string; fuelLogId: string; userId: string }
  | { type: 'FuelLogMutated'; vehicleId: string; affectedFromOdo: number; userId: string }
  | { type: 'ServiceLogRecorded'; vehicleId: string; maintenanceItemId: string; isOilChange: boolean }
  | { type: 'OdometerResetRecorded'; vehicleId: string; offsetAdded: number };

export interface IDomainEventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe<T extends DomainEvent['type']>(
    eventType: T,
    handler: (event: Extract<DomainEvent, { type: T }>) => Promise<void>,
  ): void;
}
```

---

## 4. Composition Root & Strategi Pengujian

### 4.1. Composition Root di Serverless (`bootstrap/container.ts`)

* Semua *wiring* kelas konkret dilakukan di satu fungsi `buildContainer(env)`.
* Karena Vercel Serverless dapat memakai ulang *warm function instance* (dan Next.js dev HMR me-reload modul berulang kali), `getContainer()` menyimpan instance `Pool` dan container di `globalThis` selama tidak berada dalam mode test.
* Hal ini mencegah kebocoran koneksi PostgreSQL saat *hot reload* lokal dan tetap membuat setiap suite test dapat memanggil `buildContainer()` terisolasi.

### 4.2. Piramida Testing (`Vitest`)

1. **Domain Unit Tests (Sangat Cepat, 0 I/O):** Menguji `FuelChainRecalculator`, `MaintenanceEvaluator`, `OdometerTracker`, dan `TelegramCommandParser` langsung pada data *in-memory* tanpa database maupun HTTP.
2. **Application Use Case Tests (Neon Dev/Test Branch atau PostgreSQL Lokal):** Menguji transaksi `PgUnitOfWork`, penguncian `FOR UPDATE`, mutasi *backdated*, *missed fill-up*, rollback log servis, dan *idempotency* webhook.
3. **Route Handler Contract Tests:** Menguji handler Next.js `/api/v1/*`, `/api/webhooks/telegram`, dan `/api/cron/*` dengan request `Request`/`NextRequest` standar, validasi `Zod`, JWT auth, serta secret header Telegram/Cron.

---

## 5. Konvensi Vercel Serverless Runtime

1. **Wajib Node.js Runtime:** Setiap Route Handler backend (`src/app/api/**/route.ts`) wajib mengekspor `export const runtime = 'nodejs'` (dan `export const dynamic = 'force-dynamic'` untuk endpoint GET dinamis/cron) agar kompatibel dengan `@node-rs/argon2`, `crypto.timingSafeEqual`, dan driver PostgreSQL.
2. **Larangan Fire-and-Forget:** Di serverless function, proses *background* yang tidak di-`await` dapat dihentikan begitu HTTP response dikirim. Seluruh transaksi DB, rekalkulasi, dan panggilan Telegram `sendMessage` wajib selesai di-`await` sebelum `return Response` (atau dibungkus `waitUntil` bila benar-benar non-kritis).
3. **Zero Vendor Lock-in pada Core:** `apps/web/src/app/api/**` hanya berisi parsing HTTP/cookie dan pemanggilan use case di `packages/core`. Jika suatu saat membutuhkan container VPS/worker terpisah, `packages/core` dapat langsung di-mount ke server HTTP mana pun tanpa mengubah aturan bisnis.
