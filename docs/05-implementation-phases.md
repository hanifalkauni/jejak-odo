# 05. Engineering Implementation Phases & Milestones

Dokumen ini memecah roadmap produk pada [prd.md](../prd.md) v1.3 menjadi **milestone teknis berurutan** yang disesuaikan untuk deployment **Unified Next.js di Vercel** + **Neon Serverless PostgreSQL** sejak Phase 1 (MVP).

---

## 1. Ringkasan Progress Tracker

| Phase | Milestone | Fokus Deliverable | Dependensi | Status |
| --- | --- | --- | --- | --- |
| **Phase 1 (MVP)** | `M1.1` | Monorepo `pnpm` (`packages/shared`, `packages/core`, `apps/web`) & DDL PostgreSQL | — | `Done` |
| **Phase 1 (MVP)** | `M1.2` | Pure Core Domain & Unit Test (`UT-01` s/d `UT-08`) | `M1.1` | `Done` |
| **Phase 1 (MVP)** | `M1.3` | `PgUnitOfWork`, Auth Same-Origin, Linking & Vehicles Route Handlers | `M1.2` | `Done` |
| **Phase 1 (MVP)** | `M1.4` | Fuel Logs, Oil Change & Dashboard MVP Route Handlers | `M1.3` | `Done` |
| **Phase 1 (MVP)** | `M1.5` | Telegram Bot Webhook (`/api/webhooks/telegram` + `grammY` `std/http`) | `M1.4` | `Done` |
| **Phase 1 (MVP)** | `M1.6` | Web MVP Dashboard (`apps/web` Next.js App Router) | `M1.4` | `Done` |
| **Phase 1 (MVP)** | `M1.7` | Vercel Deployment, `setWebhook`, Hardening & AC Verification | `M1.5`, `M1.6` | `In Progress (Code Ready; Pending Live Vercel Deploy)` |
| **Phase 2** | `M2.1` | Full Spare Parts, Custom Items, `service_sessions` & `/servis` | `M1.7` | `Not Started` |
| **Phase 2** | `M2.2` | Reserve-to-Reserve (`ESTIMASI`) & Odometer Reset | `M1.7` | `Not Started` |
| **Phase 2** | `M2.3` | HTTP Cron Endpoints (`/api/cron/*`), Snooze & Cleanup Jobs | `M2.1` | `Not Started` |
| **Phase 2** | `M2.4` | Web Analytics (`km/L` Trend, Monthly Expenses & TCO) | `M2.1`, `M2.2` | `Not Started` |
| **Phase 3** | `M3.1` | Data Portability (Export CSV/PDF & Import CSV/Excel) | `M2.4` | `Not Started` |
| **Phase 3** | `M3.2` | OCR Struk/Spidometer & Dukungan Penuh `ELECTRIC` ($\text{Wh/km}$) | `M2.4` | `Not Started` |
| **Phase 3** | `M3.3` | Public Multi-User Scale & SaaS Readiness (Redis RateLimit & Email) | `M2.3` | `Not Started` |

---

## 2. Diagram Alur Dependensi Milestone

```mermaid
flowchart LR
    subgraph P1["Phase 1: MVP (Unified Next.js + Serverless PostgreSQL)"]
        M1_1["M1.1: Monorepo, Shared & PG DDL"]
        M1_2["M1.2: Pure Core Domain & Unit Tests"]
        M1_3["M1.3: PgUoW, Auth & Vehicles Routes"]
        M1_4["M1.4: Fuel, Oil & Dashboard Routes"]
        M1_5["M1.5: Telegram Webhook Adapter MVP"]
        M1_6["M1.6: Web MVP Dashboard (Next.js)"]
        M1_7["M1.7: Vercel Deploy & MVP Verification"]

        M1_1 --> M1_2 --> M1_3 --> M1_4
        M1_4 --> M1_5
        M1_4 --> M1_6
        M1_5 --> M1_7
        M1_6 --> M1_7
    end

    subgraph P2["Phase 2: Full Maintenance, Proactive Alerts & Analytics"]
        M2_1["M2.1: Spare Parts, Service Sessions & /servis"]
        M2_2["M2.2: Reserve-to-Reserve & Odometer Reset"]
        M2_3["M2.3: HTTP Cron (/api/cron/*) & Snooze"]
        M2_4["M2.4: Web Analytics & TCO Charts"]

        M1_7 --> M2_1
        M1_7 --> M2_2
        M2_1 --> M2_3
        M2_1 --> M2_4
        M2_2 --> M2_4
    end

    subgraph P3["Phase 3: Enhancements & Public Scale Readiness"]
        M3_1["M3.1: Export CSV/PDF & Import CSV"]
        M3_2["M3.2: OCR Receipt & EV (Wh/km)"]
        M3_3["M3.3: Public SaaS Auth & Distributed RateLimit"]

        M2_4 --> M3_1
        M2_4 --> M3_2
        M2_3 --> M3_3
    end
```

---

## 3. Phase 1 — MVP (Core Fuel, Oil & Multi-Vehicle)

### `M1.1` — Monorepo Foundation, Shared Contracts & PostgreSQL Schema
* **Tujuan:** Menyiapkan fondasi monorepo `pnpm` (`packages/shared`, `packages/core`, `apps/web`), skema kontrak bersama, klien **Neon Serverless PostgreSQL** (`@neondatabase/serverless` + `drizzle-orm/neon-serverless`), dan migrasi skema awal.
* **Dependensi:** Tidak ada.
* **Checklist Teknis:**
  * Inisialisasi root `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint/Prettier, serta `next.config.ts` dengan `transpilePackages: ['@jejakodo/shared', '@jejakodo/core']`.
  * Bangun `packages/shared`: enum (`VehicleType`, `CoolingType`, `CalculationStatus`, `HealthStatus`, `OilBaseType`, `TelegramFlowType`), `ErrorCodes`, dan skema `Zod` awal (Auth, Vehicle, FuelLog, Maintenance).
  * Inisialisasi `packages/core`: `bootstrap/env.ts` (validasi `.env` via `Zod`), `infrastructure/database/pg/client.ts` (`@neondatabase/serverless` WebSocket `Pool` memakai `DATABASE_URL` `-pooler` dengan `max: 5`, `idleTimeoutMillis: 10000`, dan `connectionTimeoutMillis: 10000`).
  * Definisikan Drizzle PG schema (`schema.ts`) & file migrasi `0001_initial_schema.sql` untuk seluruh 13 tabel (termasuk `rate_limit_buckets`, `ALTER TABLE users ADD CONSTRAINT fk_users_default_vehicle`, dan `BIGINT` untuk ID Telegram).
  * Konfigurasi `Vitest` di `packages/shared` dan `packages/core`.
* **Referensi Desain:** [01-architecture-and-solid.md](./01-architecture-and-solid.md), [02-database-schema.md](./02-database-schema.md).
* **Definition of Done:** `pnpm typecheck` lolos dan migrasi Drizzle (`DIRECT_DATABASE_URL` / `DATABASE_URL_UNPOOLED`) berhasil diterapkan ke **Neon branch `dev`**.

### `M1.2` — Pure Core Domain & Unit Tests
* **Tujuan:** Mengimplementasikan seluruh aturan bisnis inti dalam TypeScript murni tanpa ketergantungan framework/ORM.
* **Dependensi:** `M1.1`.
* **Checklist Teknis:**
  * Definisikan seluruh port & event di `packages/core/src/domain/ports/` (`repositories.port.ts`, `unit-of-work.port.ts`, `notification.port.ts`, `rate-limiter.port.ts`, `security.port.ts`) dan `domain/events/domain-events.ts`.
  * Implementasikan `OdometerTracker` (validasi monotonik, `effective_odometer`, `syncVehicleCurrentOdometer`).
  * Implementasikan `IFuelCalculationStrategy` (`MissedFillupStrategy`, `FullToFullStrategy`, `CumulativePartialStrategy`) dan `FuelChainRecalculator` dengan `enableReserveStrategy = false` pada MVP (menghasilkan `VOID_CHAIN` untuk *cold-start partial*).
  * Implementasikan `MaintenanceEvaluator` (5 status mutually exclusive: `UNINITIALIZED`, `OK`, `WARNING`, `DUE`, `OVERDUE`, termasuk `grace_km`, `warning_km_override`, `warning_days_override`, dan evaluasi `interval_oil_cycles`).
  * Implementasikan `VehicleSeeder` (auto-seed komponen berdasarkan `type` & `cooling_type` dengan status awal `UNINITIALIZED` + preset oli).
  * Tulis unit test domain murni mencakup skenario `UT-01` s/d `UT-08`.
* **Referensi Desain:** [01-architecture-and-solid.md](./01-architecture-and-solid.md), [04-telegram-bot-and-algorithms.md](./04-telegram-bot-and-algorithms.md).
* **Definition of Done:** Seluruh test `UT-01` s/d `UT-08` hijau di `Vitest` tanpa menyentuh PostgreSQL maupun HTTP, dan 0 impor library eksternal di `packages/core/src/domain/`.

### `M1.3` — `PgUnitOfWork`, Auth Same-Origin, Linking & Vehicles Route Handlers
* **Tujuan:** Menyediakan *Composition Root* serverless-safe dan Route Handlers Next.js untuk autentikasi, profil, tautan Telegram, serta manajemen multi-vehicle.
* **Dependensi:** `M1.2`.
* **Checklist Teknis:**
  * Implementasikan `PgUnitOfWork` (`BEGIN` + `SELECT id FROM vehicles WHERE id = $1 FOR UPDATE`), `Argon2idHasher`, `JwtTokenService` (`jose`), UUIDv7 generator, `PostgresRateLimiter`, dan Drizzle PG repositories (`User`, `Vehicle`, `Maintenance`, `Notification`, `Telegram`).
  * Implementasikan `getContainer()` di `bootstrap/container.ts` dengan cache `globalThis` (aman untuk Vercel warm instance & Next.js HMR).
  * Implementasikan Route Handlers Next.js (`export const runtime = 'nodejs'`): `GET /api/v1/health`, `/api/v1/auth/*` (`REGISTRATION_ENABLED`, token rotation & reuse detection di `refresh_tokens`, cookie `HttpOnly` same-origin), `/api/v1/me`, `/api/v1/me/telegram/*` (token TTL 10 menit), dan `/api/v1/vehicles/*` (auto-seed `UNINITIALIZED`, opsional `initialOilChange`, multi-vehicle default & archive fallback).
  * Tambahkan helper `apps/web/src/server/` (`auth-guard`, `error-mapper`) serta tulis contract tests untuk Route Handlers.
* **Referensi Desain:** [03-api-contract.md](./03-api-contract.md) (Bagian 1–4), [README.md](./README.md) (ADR-03 & ADR-04).
* **Definition of Done:** Seluruh Route Handlers Auth, Profile, Linking, dan Vehicles lolos contract test (termasuk isolasi `404 VEHICLE_NOT_FOUND` lintas user).

### `M1.4` — Fuel Logs, Oil Change & Dashboard MVP Route Handlers
* **Tujuan:** Mengaktifkan fitur pencatatan BBM, ganti oli mesin, auto-recalculation, dan ringkasan dashboard.
* **Dependensi:** `M1.3`.
* **Checklist Teknis:**
  * Implementasikan `RecordFuelLogUseCase` & `MutateFuelLogUseCase` + Route Handlers `GET/POST/PATCH/DELETE /api/v1/vehicles/:vehicleId/fuel-logs` (dukungan hitung liter dari `totalCost / pricePerLiter`, `TANK_CAPACITY_WARNING` 422 / `confirmWarnings`, `CONSUMPTION_ANOMALY` warning, `missedPrevious`, backdated entry, dan rekalkulasi berantai).
  * Implementasikan `RecordMaintenanceLogUseCase` & `DeleteMaintenanceLogUseCase` + Route Handlers `GET /maintenance-items`, `POST/PATCH/DELETE /maintenance-logs` (fokus Oli Mesin, update preset base oil, sinkronisasi `current_odometer`, dan rollback `last_service_*` + `current_oil_base_type`).
  * Implementasikan `GET /api/v1/vehicles/:vehicleId/dashboard` (statistik `AKTUAL`, ringkasan pengeluaran bulan berjalan, status komponen terdekat).
  * Hubungkan `IDomainEventBus` (`FuelLogRecorded`, `FuelLogMutated`, `ServiceLogRecorded`) untuk memicu evaluasi *Reactive Reminders* (mengecualikan item yang `snoozed_until > now`).
* **Referensi Desain:** [03-api-contract.md](./03-api-contract.md) (Bagian 5–7), [04-telegram-bot-and-algorithms.md](./04-telegram-bot-and-algorithms.md) (Bagian B).
* **Definition of Done:** Integration test PostgreSQL membuktikan sisipan *backdated*, edit, hapus, dan rollback log oli menghasilkan status rantai & `current_odometer` yang 100% akurat.

### `M1.5` — Telegram Bot Adapter (MVP)
* **Tujuan:** Menghadirkan pengalaman input cepat SPBU/bengkel dan pengingat reaktif via Telegram Bot di Vercel Serverless.
* **Dependensi:** `M1.4`.
* **Checklist Teknis:**
  * Implementasikan Route Handler `POST /api/webhooks/telegram` (`export const runtime = 'nodejs'`) memakai `grammY` `webhookCallback(bot, 'std/http', { secretToken })` + verifikasi `X-Telegram-Bot-Api-Secret-Token` + idempotency `telegram_processed_updates` + skrip polling lokal (`TELEGRAM_MODE=polling`) untuk development.
  * Pastikan seluruh transaksi DB dan pengiriman `sendMessage` / `editMessageText` di-**`await`** tuntas sebelum mengembalikan `200 OK`.
  * Implementasikan `TelegramCommandParser` + unit test `UT-09` (toleransi angka `25.400`, desimal `4,2`, shorthand `55k`, default `full`).
  * Implementasikan handler command MVP: `/start [token]`, `/link <kode>`, `/unlink`, `/motor`, `/bensin`, `/oli`, `/status`, `/undo` (dengan ringkasan + konfirmasi inline), `/cancel`, `/help`.
  * Implementasikan `TelegramSessionRepository` (TTL 15 menit) untuk alur interaktif `/bensin` tanpa parameter & `/oli`, serta `callback-router.ts` (`fl:edit`, `fl:undo`, `fl:part`, `fl:miss`, `fl:conf`, `veh:sel`, `oil:type`, `undo:cf:*`, `undo:cancel`) dengan validasi kepemilikan `user_id` dan *callback acknowledgement*.
  * Tangani fallback chat belum tertaut dan akun dengan `default_vehicle_id = null`.
  * Uji idempotency webhook `UT-10` dan target latensi respon ($P_{95} < 1{,}5$ detik).
* **Referensi Desain:** [04-telegram-bot-and-algorithms.md](./04-telegram-bot-and-algorithms.md) (Bagian A), [prd.md](../prd.md) (Bagian 4.1).
* **Definition of Done:** Seluruh command & inline button MVP berjalan end-to-end dengan tes `UT-09` dan `UT-10` hijau.

### `M1.6` — Web MVP Dashboard (`apps/web`)
* **Tujuan:** Membangun antarmuka Web *mobile-first* untuk onboarding, pengelolaan motor, riwayat log, dan penautan Telegram.
* **Dependensi:** `M1.4`. *(Dapat dikerjakan paralel dengan `M1.5`.)*
* **Checklist Teknis:**
  * Setup UI `apps/web` (Tailwind CSS, `shadcn/ui`, TanStack Query, same-origin `api-client.ts` ke `/api/v1` dengan *silent token refresh* pada HTTP `401`).
  * Bangun halaman `/login` & `/register` (menghormati error `REGISTRATION_DISABLED`).
  * Bangun `/onboarding` wizard (registrasi motor pertama, opsional oli terakhir, dan langkah tautan Telegram via deep-link / short code).
  * Bangun `/dashboard` (vehicle switcher, kartu metrik `AKTUAL`, health bar oli mesin, modal cepat **+ Catat Bensin** & **+ Ganti Oli**).
  * Bangun `/fuel-logs` (tabel riwayat, filter, form *backdated*, dialog konfirmasi `TANK_CAPACITY_WARNING`, banner `CONSUMPTION_ANOMALY` dengan tombol cepat *Tandai Lupa Catat*, edit & hapus).
  * Bangun `/maintenance` (daftar status komponen + riwayat & input ganti oli).
  * Bangun `/garage` (multi-vehicle CRUD, set default, archive/unarchive) & `/settings` (profil, timezone, ambang anomali, generate token/unlink Telegram).
* **Referensi Desain:** [01-architecture-and-solid.md](./01-architecture-and-solid.md) (Bagian 2), [03-api-contract.md](./03-api-contract.md), [prd.md](../prd.md) (Bagian 4.2).
* **Definition of Done:** Seluruh alur Web MVP responsif di viewport mobile & desktop, tanpa type error atau console error.

### `M1.7` — Vercel Deployment, `setWebhook`, Hardening & MVP Acceptance Verification
* **Tujuan:** Men-deploy aplikasi ke **Vercel** + **Neon Serverless PostgreSQL**, mendaftarkan Telegram Webhook HTTPS, dan memverifikasi seluruh *Acceptance Criteria* MVP.
* **Dependensi:** `M1.5`, `M1.6`.
* **Checklist Teknis:**
  * Hubungkan project Vercel dengan **Neon** (integrasi Vercel–Neon atau env manual), atur `Neon Database Branching` (`main` untuk Production, preview branch untuk Preview Deployment), isi Environment Variables (`DATABASE_URL`, `DIRECT_DATABASE_URL`, `JWT_ACCESS_SECRET`, `TELEGRAM_*`, `REGISTRATION_ENABLED`, dll.), dan jalankan migrasi DB production.
  * Daftarkan webhook Telegram ke `https://<domain-vercel>/api/webhooks/telegram` disertai `secret_token = TELEGRAM_WEBHOOK_SECRET` via Telegram Bot API `setWebhook`.
  * Audit keamanan: cookie flags (`HttpOnly; Secure; SameSite=Lax`), rate limiting, structured logging bebas rahasia, dan validasi kepemilikan data.
  * Verifikasi end-to-end seluruh **7 skenario Acceptance Criteria MVP** di [prd.md](../prd.md#L543-L553) (*Account Linking, Multi-Vehicle, Fuel Full-to-Full & Partial, Missed Fill-up, Backdated Edit/Delete, Oil Dual-Trigger & Alert, Telegram Quick Input & Undo*).
* **Referensi Desain:** [README.md](./README.md) (Bagian 4), [prd.md](../prd.md) (Bagian 8 & 9.2).
* **Definition of Done:** Deployment Vercel Production aktif, webhook Telegram merespon stabil ($P_{95} < 1{,}5$ detik), dan 7 Acceptance Criteria MVP lulus 100%.

---

## 4. Phase 2 — Full Maintenance, Proactive Alerts & Analytics

### `M2.1` — Full Spare Parts, Custom Items & Service Sessions
* **Tujuan:** Membuka penuh pelacakan suku cadang, komponen kustom, kunjungan bengkel multi-item, dan siklus Filter Oli.
* **Dependensi:** `M1.7`.
* **Checklist Teknis:**
  * Aktifkan Route Handlers `POST /api/v1/vehicles/:vehicleId/maintenance-items` (custom item), `PATCH .../maintenance-items/:itemId` (`actionType`, `intervalOilCycles`, `warningDaysOverride`, mute `isActive`), dan `POST /api/v1/vehicles/:vehicleId/service-sessions`.
  * Implementasikan inkremen & rollback deterministik `oil_cycles_since_last` pada item berbasis siklus oli saat log oli ditambah, diedit, atau dihapus.
  * Implementasikan command `/servis` multi-select di Telegram Bot dan UI *Service Session* serta kelola komponen di `/maintenance` Web.
* **Definition of Done:** 1 kunjungan bengkel dapat mencatat beberapa komponen sekaligus dalam 1 nota dan Filter Oli memicu `WARNING`/`DUE`/`OVERDUE` berdasarkan siklus oli maupun KM.

### `M2.2` — Reserve-to-Reserve (`ESTIMASI`) & Odometer Reset
* **Tujuan:** Mendukung perhitungan BBM mode indikator kedip/`E` (`ESTIMASI`) serta penggantian spidometer (*odometer reset*).
* **Dependensi:** `M1.7`.
* **Checklist Teknis:**
  * Implementasikan `ReserveToReserveStrategy` dan aktifkan `enableReserveStrategy = true` di `FuelChainRecalculator` (memisahkan metrik `ESTIMATED` vs `ACTUAL` di `/dashboard`).
  * Implementasikan `OdometerResetService` dan Route Handler `POST /api/v1/vehicles/:vehicleId/odometer-resets`, termasuk kalkulasi offset historis untuk *backdated log* pra-reset dan `maxResetEffectiveOdo` pada `syncVehicleCurrentOdometer`.
  * Tambahkan UI **Catat Ganti Spidometer** di `/garage` Web.
* **Definition of Done:** Unit test membuktikan segmen `E-to-E` tidak pernah mencampuri rata-rata `AKTUAL`, dan sisa jarak komponen lama tetap akurat setelah spidometer direset ke `0 km`.

### `M2.3` — HTTP Cron Endpoints (`/api/cron/*`), Snooze & Cleanup Jobs
* **Tujuan:** Menjalankan pengingat proaktif harian berbasis timezone user tanpa spam di Vercel Hobby/Pro, plus fitur *Snooze*.
* **Dependensi:** `M2.1`.
* **Checklist Teknis:**
  * Implementasikan Route Handlers `GET/POST /api/cron/reminders` dan `/api/cron/cleanup` (`export const runtime = 'nodejs'`, validasi `Authorization: Bearer <CRON_SECRET>` dengan `timingSafeEqual`).
  * Implementasikan `ProactiveReminderJob` (aturan eskalasi status `OK → WARNING → DUE → OVERDUE`, pengingat mingguan 7 hari, pencatatan `notification_logs`, dan seluruh pengiriman Telegram di-`await` sebelum response HTTP).
  * Konfigurasi external cron gratis per jam (`cron-job.org` / GitHub Actions / Upstash QStash) untuk **Vercel Hobby**, serta siapkan `vercel.json` jika suatu saat beralih ke **Vercel Pro**.
  * Aktifkan endpoint `POST / DELETE .../maintenance-items/:itemId/snooze` dan tombol inline `mi:snz7:<itemId>` di Telegram.
* **Definition of Done:** Pengujian cron membuktikan nol duplikasi alert dalam status yang sama, item yang di-snooze disembunyikan selama 7 hari, dan baris kedaluwarsa di DB terbersihkan otomatis.

### `M2.4` — Web Analytics & TCO Dashboard
* **Tujuan:** Menyajikan visualisasi tren efisiensi BBM, pengeluaran bulanan, dan *Total Cost of Ownership* (TCO).
* **Dependensi:** `M2.1`, `M2.2`.
* **Checklist Teknis:**
  * Implementasikan Route Handlers `GET /api/v1/vehicles/:vehicleId/analytics/fuel-trend` dan `.../expenses`.
  * Bangun halaman `/analytics` di Next.js dengan grafik garis tren $\text{km/L}$ (`Recharts`, memisahkan seri `AKTUAL` vs `ESTIMASI`) dan grafik batang pengeluaran bulanan (BBM vs Servis) + ringkasan TCO per motor.
* **Definition of Done:** Grafik merender data `5.000+` log dengan query terindeks (< 500 ms) dan tetap terbaca baik di layar ponsel.

---

## 5. Phase 3 — Enhancements, Scale & Public Readiness

### `M3.1` — Data Portability (Export CSV/PDF & Import CSV/Excel)
* **Tujuan:** Memungkinkan pengguna mencadangkan atau memindahkan riwayat log BBM & servis ke/dari spreadsheet maupun laporan cetak.
* **Dependensi:** `M2.4`.
* **Checklist Teknis:**
  * Implementasikan ekspor riwayat BBM & servis ke format CSV dan laporan ringkas PDF per motor/rentang tanggal.
  * Implementasikan wizard impor CSV/Excel dengan tahap *dry-run preview* (deteksi error format & konflik monotonik odometer) sebelum eksekusi atomik + auto-recalculation.
* **Definition of Done:** Data hasil ekspor dapat diimpor ulang tanpa kehilangan presisi `km/L` atau merusak rantai kronologis.

### `M3.2` — Advanced Capabilities (OCR Receipt & EV Support)
* **Tujuan:** Mengurangi ketikan manual via foto struk/spidometer dan mengaktifkan dukungan penuh motor listrik.
* **Dependensi:** `M2.4`.
* **Checklist Teknis:**
  * Bangun port `IReceiptOcrExtractor` + adapter eksperimental untuk membaca liter/biaya dari foto struk SPBU atau angka odo dari foto spidometer (dikirim lewat Telegram foto atau upload Web untuk konfirmasi user).
  * Implementasikan `EvEfficiencyStrategy` ($\text{Wh/km}$ / $\text{kWh}$ pengisian daya) dan *auto-seeding* komponen khusus motor tipe `ELECTRIC` (baterai, kampas rem, ban, minyak rem).
* **Definition of Done:** Motor `ELECTRIC` aktif penuh dengan metrik efisiensi daya yang terpisah dari $\text{km/L}$ bensin tanpa mengubah `FuelChainRecalculator` inti.

### `M3.3` — Public Multi-User Scale & SaaS Readiness
* **Tujuan:** Menyiapkan aplikasi agar tangguh dipakai banyak pengguna publik secara bersamaan di Vercel (tanpa lagi butuh migrasi DB karena PostgreSQL aktif sejak M1.1).
* **Dependensi:** `M2.3`.
* **Checklist Teknis:**
  * Implementasikan adapter `UpstashRedisRateLimiter` di balik port `IRateLimiter` untuk rate-limiting terdistribusi berlatensi rendah.
  * Tambahkan alur *email verification* dan *forgot/reset password* via `INotificationChannel` (`EmailNotifier` — misal Resend/SMTP).
  * Aktifkan Vercel Cron native di `vercel.json` (jika upgrade Pro) atau QStash workflow, serta lakukan audit isolasi multi-tenant dan indeks kueri PostgreSQL.
* **Definition of Done:** Uji beban multi-user dan *rate-limit* terdistribusi lolos tanpa kebocoran data lintas tenant atau kehabisan koneksi database.
