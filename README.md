<!-- readme-architect:start(hero) -->
<div align="center">

# JejakOdo

**Sistem Pelacakan Konsumsi BBM (`km/L`), Jadwal Ganti Oli Dual-Trigger, dan Kesehatan Suku Cadang Sepeda Motor berbasis Web & Telegram Bot.**

![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-7aa2f7?style=for-the-badge&logo=typescript&logoColor=white)
![Next.js 15](https://img.shields.io/badge/Next.js-15.5-1a1b26?style=for-the-badge&logo=nextdotjs&logoColor=white)
![Neon PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon_Serverless-9ece6a?style=for-the-badge&logo=postgresql&logoColor=white)
![grammY Telegram Bot](https://img.shields.io/badge/Telegram_Bot-grammY-7dcfff?style=for-the-badge&logo=telegram&logoColor=white)
![Unit Tests: 42 Passed](https://img.shields.io/badge/Vitest-42_Passed-9ece6a?style=for-the-badge&logo=vitest&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-bb9af7?style=for-the-badge)

<p align="center">
  <a href="#gambaran-umum">Gambaran Umum</a> •
  <a href="#fitur-utama">Fitur Utama</a> •
  <a href="#arsitektur-sistem">Arsitektur</a> •
  <a href="#instalasi-dan-memulai">Quickstart</a> •
  <a href="#referensi-api-dan-bot">Referensi API &amp; Bot</a> •
  <a href="#deployment-vercel-dan-neon">Deployment</a> •
  <a href="#troubleshooting-dan-faq">FAQ</a>
</p>

</div>
<!-- readme-architect:end(hero) -->

---

<!-- readme-architect:start(overview) -->
## Gambaran Umum

Banyak pengendara motor sering lupa kapan terakhir mengganti oli mesin atau ingin mencatat isi bensin di SPBU secara cepat tanpa membuka formulir web yang rumit. Selain itu, catatan pengisian eceran (*partial*) atau lupa mencatat satu sesi pengisian sering membuat angka konsumsi `km/L` rata-rata menjadi meleset jauh.

**JejakOdo** menyelesaikan masalah tersebut dengan menggabungkan:
- **Bot Telegram cepat di SPBU** (`/bensin 25400 4,2 55k`, `/oli`, `/status`, `/motor`, `/undo`) untuk input harian dalam hitungan detik.
- **Dashboard Web Mobile-First** (Next.js App Router) untuk onboarding, manajemen banyak motor, entri *backdated*, penyuntingan riwayat, dan pengaturan ambang anomali.
- **Mesin Rekalkulasi Kronologis Berantai** yang menjaga statistik **Aktual (`Full-to-Full`)** tetap akurat meskipun terdapat pengisian *partial*, *missed fill-up* (`VOID_CHAIN`), atau koreksi catatan lampau.
<!-- readme-architect:end(overview) -->

---

<!-- readme-architect:start(features) -->
<span id="fitur-utama"></span>

## Fitur Utama

| Fitur | Kategori | Deskripsi Teknis |
| :--- | :--- | :--- |
| **Fuel Chain Recalculation** | Core Domain | Menghitung konsumsi `km/L` aktual pada pengisian *Full-to-Full*, mengakumulasi pengisian *Partial* (`ACCUMULATING`) hingga *Full* berikutnya, dan memutus rantai (`VOID_CHAIN`) saat `missedPrevious = true`. |
| **Oil Dual-Trigger & Alerts** | Perawatan | Mengevaluasi kesehatan komponen berdasarkan **jarak tempuh (`km`) dan waktu (`bulan`)** mana yang lebih dulu tercapai (`UNINITIALIZED`, `OK`, `WARNING`, `DUE`, `OVERDUE`) beserta *Reactive Reminders* setiap kali input BBM baru. |
| **Telegram Bot Adapter** | Integrasi | Dibangun dengan `grammY` (`webhook` HTTPS untuk Vercel dan `polling` untuk dev lokal), parser toleran (`25.400`, `4,2`, `55k`, `30rb`), sesi percakapan TTL 15 menit, inline button `<= 64` byte, dan idempotensi `update_id`. |
| **Multi-Vehicle Garage** | Manajemen | Mendukung banyak sepeda motor (`MATIC`, `BEBEK`, `SPORT_MANUAL`, `ELECTRIC`) dengan sinkronisasi motor aktif default antara Dashboard Web dan Telegram `/motor`. |
| **Deteksi Anomali & Tangki** | Kualitas Data | Peringatan lunak (`TANK_CAPACITY_WARNING` HTTP 422) saat liter melebihi kapasitas tangki dan peringatan `CONSUMPTION_ANOMALY` dengan tombol cepat *Tandai Lupa Catat*. |
| **Same-Origin Auth & Rate Limit** | Keamanan | Hash password Argon2id, Access Token JWT berumur pendek (`in-memory` di klien), rotasi Refresh Token cookie `HttpOnly; SameSite=Lax`, serta `PostgresRateLimiter`. |
<!-- readme-architect:end(features) -->

---

<!-- readme-architect:start(architecture) -->
<span id="arsitektur-sistem"></span>

## Arsitektur Sistem

JejakOdo mengadopsi **Clean Architecture & SOLID** dalam satu project **Next.js Fullstack Monorepo** pada **Vercel (region `sin1`)** dan **Neon Serverless PostgreSQL**, di mana layer `domain/` murni 100% TypeScript tanpa ketergantungan framework atau ORM.

```mermaid
flowchart TB
    WebClient["Web Browser (Next.js Client UI)"] -->|Same-Origin HTTPS + Cookie| NextRouter["Next.js App Router (Vercel sin1)"]
    TgAPI["Telegram Bot API"] -->|Webhook HTTPS + Secret Token| NextRouter
    NextRouter -->|"Auth Guard & Rate Limiter"| UseCases["Application UseCases (@jejakodo/core)"]
    UseCases -->|"SELECT ... FOR UPDATE (PgUnitOfWork)"| Domain["Pure Domain Services (OdometerTracker, FuelChain, Maintenance)"]
    UseCases -->|"Drizzle ORM + @neondatabase/serverless Pool"| NeonDB[("Neon Serverless PostgreSQL (13 Tabel)")]
    NextRouter -->|sendMessage / editMessageText| TgAPI
```

> **Ringkasan Aksesibilitas Alur:** Alur permintaan berasal dari browser pengguna (same-origin) maupun Telegram Bot API (melalui webhook terautentikasi secret header) menuju Route Handlers Next.js pada runtime Node.js. Seluruh permintaan diteruskan ke layer UseCase di `@jejakodo/core` yang menjalankan aturan bisnis murni di layer domain serta mengunci transaksi per kendaraan di Neon Serverless PostgreSQL sebelum mengembalikan respons.
<!-- readme-architect:end(architecture) -->

---

<!-- readme-architect:start(directory) -->
## Struktur Direktori Proyek

```text
jejakodo/
├── 📦 apps/
│   └── 📁 web/                               # Next.js 15 App Router (UI + API Route Handlers)
│       ├── ⚙️ next.config.ts                 # Security headers, transpilePackages, external Argon2
│       ├── ⚙️ package.json
│       └── 📁 src/
│           ├── 📁 app/                       # Halaman UI (/dashboard, /fuel-logs, /maintenance, /garage, /settings) & /api/*
│           ├── 📁 components/                # UI primitives, AppShell, AuthProvider & modal aksi cepat
│           ├── 📁 lib/                       # API client (in-memory token + silent refresh), types & formatters
│           └── 📁 server/http/               # Auth guard JWT, Postgres rate limiter & JSON error mapper
├── 📦 packages/
│   ├── ⚙️ core/                              # Clean Architecture Core (Domain, Application, Infrastructure)
│   │   ├── ⚙️ drizzle.config.ts              # Konfigurasi migrasi Drizzle Kit
│   │   └── 📁 src/
│   │       ├── 📁 domain/                    # Pure TS: entities, events, ports, strategies & domain services
│   │       ├── 📁 application/               # UseCases: auth, profile, vehicle, fuel, maintenance, dashboard, telegram
│   │       ├── 📁 infrastructure/            # Drizzle PG repositories, PgUnitOfWork, Argon2/JWT, grammY bot & CLI
│   │       └── 📁 bootstrap/                 # Env schema (Zod) & Composition Root (container.ts)
│   └── ⚙️ shared/                            # Enum domain, AppError/ErrorCodes & skema validasi Zod bersama
├── 📖 docs/                                  # Dokumentasi teknis arsitektur, DB DDL, API contract & deploy guide
├── ⚙️ package.json                           # Root workspace scripts (pnpm)
├── 📄 pnpm-workspace.yaml                    # Konfigurasi pnpm workspaces
├── 📄 prd.md                                 # Product Requirements Document (v1.3)
├── ⚙️ tsconfig.base.json                     # Konfigurasi dasar TypeScript strict ESM
├── ⚙️ vercel.json                            # Konfigurasi build & region sin1 untuk Vercel
└── ⚙️ .env.example                           # Template variabel lingkungan
```

### Workspace Monorepo

| Paket | Lokasi | Peran Utama |
| :--- | :--- | :--- |
| `@jejakodo/shared` | `packages/shared` | Enum (`VehicleType`, `OilBaseType`, `HealthStatus`, `FuelCalculationStatus`), `AppError`, dan skema Zod. |
| `@jejakodo/core` | `packages/core` | Domain murni, UseCases, PgUnitOfWork (`FOR UPDATE`), Drizzle repositories, dan adaptor bot Telegram (`grammY`). |
| `@jejakodo/web` | `apps/web` | Antarmuka Web Next.js App Router, API Route Handlers (`/api/v1/*`), dan endpoint `/api/webhooks/telegram`. |
<!-- readme-architect:end(directory) -->

---

<!-- readme-architect:start(techstack) -->
## Stack Teknologi

| Lapisan | Teknologi | Versi / Catatan |
| :--- | :--- | :--- |
| **Bahasa & Runtime** | TypeScript, Node.js | TypeScript `^5.8.2`, Node.js `>=22.0.0`, pnpm `12.4.1` |
| **Web Framework & UI** | Next.js, React, Tailwind CSS, TanStack Query | Next.js `^15.2.3` (`15.5.29`), React `^19.0.0`, Tailwind `^4.0.14`, TanStack Query `^5.66.0` |
| **Database & ORM** | Neon Serverless PostgreSQL, Drizzle ORM | `@neondatabase/serverless` `^0.10.4`, `drizzle-orm` `^0.40.0` |
| **Bot Telegram** | grammY | `^1.35.0` (`webhook` HTTP & `polling` dev lokal) |
| **Keamanan & Validasi** | Argon2id, JOSE (JWT), Zod | `@node-rs/argon2` `^2.0.2`, `jose` `^6.0.10`, `zod` `^3.24.2` |
| **Testing** | Vitest | `^3.0.8` |
<!-- readme-architect:end(techstack) -->

---

<!-- readme-architect:start(prerequisites) -->
## Prasyarat

Sebelum menjalankan JejakOdo secara lokal, pastikan perangkat Anda telah memiliki:
1. **Node.js `>= 22.0.0`** (mendukung `process.loadEnvFile` bawaan dan global `WebSocket` untuk driver Neon).
2. **pnpm `12.x`** (`corepack enable` atau instalasi global `pnpm`).
3. **Database PostgreSQL** di [Neon](https://neon.tech) (disarankan region `ap-southeast-1` / Singapore) beserta dua URL koneksi (*pooled* `-pooler` dan *direct unpooled*).
4. **Token Bot Telegram** dari [@BotFather](https://t.me/BotFather) jika ingin menguji fitur bot secara langsung.
<!-- readme-architect:end(prerequisites) -->

---

<!-- readme-architect:start(setup) -->
<span id="instalasi-dan-memulai"></span>

## Instalasi dan Memulai

Ikuti langkah berikut untuk menjalankan aplikasi web dan bot Telegram di lingkungan lokal:

### 1. Kloning & Instalasi Dependensi

```bash
git clone <url-repositori-anda> jejakodo
cd jejakodo
pnpm install
```

### 2. Konfigurasi File `.env`

Salin template variabel lingkungan lalu isi koneksi Neon serta secret lokal Anda:

```bash
cp .env.example .env
```

*(Pada PowerShell Windows, gunakan `Copy-Item .env.example .env`.)*

### 3. Jalankan Migrasi Database ke Neon

Pastikan `DIRECT_DATABASE_URL` menunjuk ke endpoint Neon **unpooled** (tanpa `-pooler`), lalu jalankan migrasi awal 13 tabel PostgreSQL:

```bash
pnpm db:migrate
```

### 4. Jalankan Server Web & Bot Polling Lokal

Buka dua terminal terpisah (pastikan `TELEGRAM_MODE=polling` dan `COOKIE_SECURE=false` pada `.env` lokal):

```bash
# Terminal 1 — Menjalankan Next.js App Router (http://localhost:3000)
pnpm dev

# Terminal 2 — Menjalankan long polling Bot Telegram untuk development
pnpm bot:dev
```

Aplikasi web dapat diakses melalui `http://localhost:3000`.
<!-- readme-architect:end(setup) -->

---

<!-- readme-architect:start(env) -->
## Variabel Lingkungan (`.env`)

Seluruh konfigurasi divalidasi secara ketat saat runtime melalui `envSchema` di [env.ts](./packages/core/src/bootstrap/env.ts). Daftar lengkap variabel tersedia di [.env.example](./.env.example):

| Variabel | Wajib | Default / Contoh | Keterangan |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Tidak | `development` | Mode runtime (`development` \| `test` \| `production`). |
| `APP_PUBLIC_URL` | Tidak | `http://localhost:3000` | URL publik HTTPS aplikasi web (wajib `https://` saat mendaftarkan webhook produksi). |
| `REGISTRATION_ENABLED` | Tidak | `true` | Atur `false` setelah akun pribadi dibuat untuk menutup registrasi publik. |
| `DATABASE_URL` | **Ya** | `<neon_pooled_postgres_url>` | URL koneksi Neon **pooled** (`-pooler`) untuk `@neondatabase/serverless` `Pool`. |
| `DIRECT_DATABASE_URL` | Kondisional | `<neon_direct_postgres_url>` | URL koneksi Neon **direct/unpooled** untuk migrasi Drizzle (atau gunakan `DATABASE_URL_UNPOOLED`). |
| `JWT_ACCESS_SECRET` | **Ya** | `<random_min_32_chars>` | Secret minimal 32 karakter untuk menandatangani JWT Access Token. |
| `JWT_ACCESS_TTL_SECONDS` | Tidak | `900` | Masa berlaku Access Token dalam detik (default 15 menit). |
| `REFRESH_TOKEN_TTL_DAYS` | Tidak | `30` | Masa berlaku cookie Refresh Token dalam hari. |
| `COOKIE_SECURE` | Tidak | `true` (`false` di localhost) | Flag `Secure` pada cookie refresh `HttpOnly; SameSite=Lax`. |
| `TELEGRAM_MODE` | Tidak | `webhook` (`polling` di lokal) | Mode operasi bot Telegram (`webhook` atau `polling`). |
| `TELEGRAM_BOT_TOKEN` | Kondisional | `<botfather_token>` | Token bot dari `@BotFather` (wajib saat bot aktif). |
| `TELEGRAM_BOT_USERNAME` | Tidak | `JejakOdoBot` | Username bot (tanpa `@`) untuk membuat deep-link tautan akun. |
| `TELEGRAM_WEBHOOK_SECRET` | Kondisional | `<random_min_32_chars>` | Secret minimal 32 karakter untuk memvalidasi header `X-Telegram-Bot-Api-Secret-Token`. |
| `CRON_SECRET` | Phase 2 | `<random_min_32_chars>` | Secret otorisasi Bearer untuk endpoint `/api/cron/*` pada Phase 2. |
| `RATE_LIMIT_STORE` | Tidak | `postgres` | Penyimpanan bucket rate limiter (`postgres` menggunakan tabel `rate_limit_buckets`). |
<!-- readme-architect:end(env) -->

---

<!-- readme-architect:start(api) -->
<span id="referensi-api-dan-bot"></span>

## Penggunaan, Perintah Bot Telegram & Referensi API

### Panduan Perintah Bot Telegram

| Perintah | Contoh Input | Deskripsi |
| :--- | :--- | :--- |
| `/start [token]` | `/start <token_deep_link>` | Menyambut pengguna atau menautkan akun via deep-link dari aplikasi web (berlaku 10 menit). |
| `/link <kode>` | `/link A7K9M2` | Menautkan chat Telegram menggunakan kode tautan 6 karakter dari Pengaturan Web. |
| `/unlink` | `/unlink` | Memutuskan tautan chat Telegram dari akun JejakOdo (dengan konfirmasi tombol inline). |
| `/motor [arg]` | `/motor` atau `/motor 2` | Menampilkan daftar motor aktif dengan tombol inline atau mengganti motor aktif cepat. |
| `/bensin [args]` | `/bensin 25400 4,2 55k` | Mencatat pengisian BBM (`25.400`, `4,2`, `55k`/`30rb`, `full\|partial\|e`). Tanpa argumen masuk ke mode tanya-jawab (TTL 15 menit). |
| `/oli` | `/oli` | Memulai alur pencatatan ganti oli mesin (odometer, pilihan preset jenis oli, biaya). |
| `/status` | `/status` | Menampilkan rata-rata `km/L`, pengeluaran bulan berjalan, serta status kesehatan seluruh komponen. |
| `/undo` | `/undo` | Membatalkan catatan BBM atau servis terakhir pada motor aktif setelah konfirmasi tombol inline. |
| `/cancel` | `/cancel` | Membatalkan sesi tanya-jawab interaktif yang sedang berjalan. |
| `/help` | `/help` | Menampilkan ringkasan seluruh perintah bot yang tersedia. |

### Referensi Endpoint HTTP API

<details>
<summary><b>Lihat Daftar 20 Route Handlers Next.js (`/api/v1/*` &amp; `/api/webhooks/telegram`)</b></summary>

#### Health & Webhook
- `GET /api/v1/health` — Pemeriksaan konektivitas database Neon PostgreSQL (`200 ok` / `503 degraded`).
- `POST /api/webhooks/telegram` — Endpoint webhook `grammY` dengan verifikasi konstan-waktu `X-Telegram-Bot-Api-Secret-Token` dan idempotensi `update_id`.

#### Autentikasi & Profil
- `POST /api/v1/auth/register` — Registrasi akun baru (menghormati `REGISTRATION_ENABLED`).
- `POST /api/v1/auth/login` — Login kredensial dan set cookie refresh token `HttpOnly`.
- `POST /api/v1/auth/refresh` — Rotasi refresh token dan penerbitan access token baru (*reuse detection*).
- `POST /api/v1/auth/logout` — Mencabut refresh token aktif dan membersihkan cookie.
- `GET /api/v1/me` — Mengambil profil pengguna lengkap beserta ambang anomali & status Telegram.
- `PATCH /api/v1/me` — Memperbarui nama, zona waktu, jam pengingat, motor default, dan ambang anomali BBM.
- `GET /api/v1/me/telegram` — Mengecek status tautan Telegram akun saat ini.
- `POST /api/v1/me/telegram/link-token` — Menghasilkan deep-link dan kode 6 karakter sekali pakai (TTL 10 menit).
- `DELETE /api/v1/me/telegram` — Memutuskan tautan Telegram dari akun.

#### Garasi Motor, BBM, Perawatan & Dashboard
- `GET /api/v1/vehicles` & `POST /api/v1/vehicles` — Daftar motor (`?includeArchived=true`) dan tambah motor baru (auto-seed item perawatan).
- `GET /api/v1/vehicles/:vehicleId`, `PATCH`, `DELETE` — Detail, ubah, dan hapus permanen motor (terisolasi per kepemilikan `userId`).
- `POST /api/v1/vehicles/:vehicleId/set-default` — Mengubah motor aktif default untuk Web & Telegram.
- `POST /api/v1/vehicles/:vehicleId/archive` — Mengarsipkan atau memulihkan motor.
- `GET /api/v1/vehicles/:vehicleId/dashboard` — Ringkasan KPI `AKTUAL`, pengeluaran bulanan, dan prioritas komponen.
- `GET /api/v1/vehicles/:vehicleId/fuel-logs` & `POST` — Riwayat BBM terpaginasi (filter `status`, `from`, `to`) dan catat pengisian BBM.
- `PATCH /api/v1/vehicles/:vehicleId/fuel-logs/:logId` & `DELETE` — Edit atau hapus log BBM beserta rekalkulasi rantai kronologis otomatis.
- `GET /api/v1/vehicles/:vehicleId/maintenance-items` & `PATCH .../maintenance-items/:itemId` — Daftar status komponen perawatan dan ubah interval custom.
- `GET /api/v1/vehicles/:vehicleId/maintenance-logs` & `POST`, `PATCH .../maintenance-logs/:logId`, `DELETE` — Riwayat, pencatatan, pembaruan, dan penghapusan (rollback jadwal & odometer) log perawatan.

</details>
<!-- readme-architect:end(api) -->

---

<!-- readme-architect:start(testing) -->
## Pengujian & Jaminan Kualitas

Seluruh workspace dilindungi oleh pemeriksaan tipe TypeScript ketat, audit kemurnian Clean Architecture, dan suite **42 unit & acceptance test** di `Vitest`:

```bash
# 1. Pemeriksaan tipe TypeScript lintas shared, core, dan web
pnpm typecheck

# 2. Menjalankan seluruh unit & acceptance test (Vitest)
pnpm test

# 3. Verifikasi build produksi Next.js
pnpm build
```

Cakupan test terverifikasi:
- **`@jejakodo/shared` (5 tests):** Validasi skema Zod untuk Auth, Vehicle, FuelLog (termasuk turunan biaya/liter), dan Maintenance.
- **`@jejakodo/core` (33 tests):** Algoritma `FuelChainRecalculator` & `MaintenanceEvaluator` (`UT-01` s/d `UT-08`), `AuthUseCase`/`VehicleUseCase`/`FuelLogUseCase`/`MaintenanceUseCase`/`DashboardUseCase`, `TelegramCommandParser` & idempotensi webhook (`UT-09`, `UT-10`), serta seluruh **7 skenario Acceptance Criteria MVP** (`AC-1` s/d `AC-7`).
- **`@jejakodo/web` (4 tests):** Pengujian formatter satuan Indonesia (`km`, `L`, `km/L`, `Rp`) dan konversi datetime lokal.
<!-- readme-architect:end(testing) -->

---

<!-- readme-architect:start(deployment) -->
<span id="deployment-vercel-dan-neon"></span>

## Deployment (Vercel & Neon)

JejakOdo dirancang agar langsung siap di-deploy ke **Vercel** (satu project) dengan **Neon Serverless PostgreSQL** sebagaimana terkonfigurasi pada [vercel.json](./vercel.json):

1. Hubungkan repositori ke **Vercel** (region serverless `sin1`, perintah build `pnpm --filter @jejakodo/web build`).
2. Siapkan Environment Variables production di Vercel Dashboard (`NODE_ENV=production`, `COOKIE_SECURE=true`, `TELEGRAM_MODE=webhook`, `DATABASE_URL`, `DIRECT_DATABASE_URL`, dan secret minimal 32 karakter).
3. Pastikan migrasi schema Neon branch `main` telah diterapkan (`pnpm db:migrate`).
4. Setelah domain HTTPS Vercel aktif, daftarkan webhook Telegram Bot API menggunakan CLI bawaan:

```bash
# Daftarkan webhook ke https://<domain-vercel>/api/webhooks/telegram
pnpm bot:webhook:set

# Periksa status webhook aktif di Telegram Bot API
pnpm bot:webhook:info

# Hapus webhook sementara jika ingin kembali ke mode polling lokal
pnpm bot:webhook:delete
```

Lihat panduan rinci beserta checklist *smoke test* produksi pada [docs/06-vercel-deployment-guide.md](./docs/06-vercel-deployment-guide.md).
<!-- readme-architect:end(deployment) -->

---

<!-- readme-architect:start(troubleshooting) -->
<span id="troubleshooting-dan-faq"></span>

## Troubleshooting & FAQ

<details>
<summary><b>Lihat Pertanyaan &amp; Solusi Kendala Umum</b></summary>

### 1. Migrasi `pnpm db:migrate` gagal atau timeout di Neon
Pastikan `DIRECT_DATABASE_URL` (atau `DATABASE_URL_UNPOOLED`) mengarah ke endpoint **tanpa `-pooler`**, sedangkan `DATABASE_URL` menggunakan endpoint **`-pooler`** dengan parameter `?sslmode=require`.

### 2. Bot Telegram tidak merespons di localhost saat menjalankan `pnpm bot:dev`
Jika token bot tersebut sebelumnya pernah didaftarkan dengan webhook HTTPS (`setWebhook`), Telegram tidak akan mengirimkan update ke long polling. Jalankan `pnpm bot:webhook:delete` terlebih dahulu, dan pastikan `TELEGRAM_MODE=polling` di `.env` lokal.

### 3. Muncul `TANK_CAPACITY_WARNING` (HTTP 422) saat mencatat bensin
Sistem mendeteksi volume liter melebihi kapasitas tangki motor yang terdaftar. Periksa kembali angka liter yang dimasukkan atau klik **"Ya, Tetap Simpan"** di Web / tombol konfirmasi inline di Telegram (`confirmWarnings: true`).

### 4. Registrasi ditolak dengan error `REGISTRATION_DISABLED` (HTTP 403)
Variabel `REGISTRATION_ENABLED` sedang disetel ke `false` untuk mode penggunaan pribadi tertutup. Ubah menjadi `true` sementara jika Anda perlu membuat akun baru.

</details>
<!-- readme-architect:end(troubleshooting) -->

---

<!-- readme-architect:start(license) -->
## Dokumentasi Teknis, Keamanan & Lisensi

### Indeks Dokumentasi Lanjutan
- [Product Requirements Document (PRD v1.3)](./prd.md)
- [Ringkasan Arsitektur & ADR](./docs/README.md)
- [Clean Architecture, SOLID & Boundary Rules](./docs/01-architecture-and-solid.md)
- [Skema Database PostgreSQL (13 Tabel)](./docs/02-database-schema.md)
- [Kontrak REST API v1](./docs/03-api-contract.md)
- [Desain Telegram Bot & Algoritma Inti](./docs/04-telegram-bot-and-algorithms.md)
- [Peta Fase Implementasi (M1.1–M3.3)](./docs/05-implementation-phases.md)
- [Panduan Deployment Vercel & Neon](./docs/06-vercel-deployment-guide.md)

### Kontribusi
Kontribusi pengembangan dapat dilakukan dengan membuat branch terpisah, menjaga kemurnian layer `packages/core/src/domain/`, serta memastikan seluruh pemeriksaan `pnpm typecheck`, `pnpm test`, dan `pnpm build` lolos sebelum mengajukan Pull Request.

### Praktik Keamanan
- Password di-hash memakai **Argon2id** (`@node-rs/argon2`), Access Token JWT disimpan hanya di memori browser, dan Refresh Token memakai cookie `HttpOnly; Secure; SameSite=Lax` dengan deteksi pemakaian ulang (*reuse detection*).
- Endpoint webhook Telegram memverifikasi header `X-Telegram-Bot-Api-Secret-Token` dengan `crypto.timingSafeEqual`, sedangkan Next.js menyertakan security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, dan `Cache-Control: no-store` untuk `/api/*`).
- Untuk pelaporan bug keamanan secara privat, silakan hubungi pengelola repositori secara langsung sebelum mempublikasikan isu.

### Lisensi & Hak Cipta (SPDX 3.0)

```text
SPDX-License-Identifier: MIT
Copyright (c) 2026 JejakOdo Contributors. All rights reserved.
```
<!-- readme-architect:end(license) -->
