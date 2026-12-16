# JejakOdo — Technical Design Documentation

Dokumen desain teknis resmi untuk **JejakOdo** berdasarkan [prd.md](../prd.md) (**Versi 1.3**). Desain ini disesuaikan untuk deployment cloud serverless di **Vercel** sebagai satu proyek terpadu (**Unified Next.js App Router**) dengan **Neon Serverless PostgreSQL** sejak MVP, sekaligus mempertahankan arsitektur **SOLID + Clean Architecture** agar *core domain* tetap portabel dan siap skala ke multi-user SaaS.

---

## 1. Peta Dokumen

| Dokumen | Fokus Bahasan |
| --- | --- |
| [prd.md](../prd.md) | Product Requirements Document (v1.3) — aturan bisnis, ruang lingkup MVP, dan Acceptance Criteria |
| [01-architecture-and-solid.md](./01-architecture-and-solid.md) | Arsitektur Modular Monolith untuk Vercel, struktur monorepo `pnpm` (`packages/core`), blueprint interface SOLID TypeScript, dan konvensi Serverless Runtime |
| [02-database-schema.md](./02-database-schema.md) | ERD 13 entitas, DDL native **PostgreSQL** (`0001_initial_schema.sql`), indeks strategis, dan konfigurasi koneksi **Neon** (`Pool` pooled vs direct) |
| [03-api-contract.md](./03-api-contract.md) | Kontrak REST API same-origin (`/api/v1/*`), internal Cron endpoints (`/api/cron/*`), autentikasi JWT + Refresh Cookie, dan katalog kode error |
| [04-telegram-bot-and-algorithms.md](./04-telegram-bot-and-algorithms.md) | Webhook Telegram (`/api/webhooks/telegram` via `grammY` `std/http`), parser `/bensin`, `callback_data` ($\le 64$ byte), state machine sesi, dan pseudocode algoritma inti |
| [05-implementation-phases.md](./05-implementation-phases.md) | Pemecahan Phase 1–3 menjadi milestone teknis (`M1.1`–`M3.3`), dependensi, checklist eksekusi, dan Definition of Done |

---

## 2. Ringkasan Tech Stack (Vercel Serverless)

| Layer | Teknologi Terpilih | Catatan Implementasi |
| --- | --- | --- |
| **Monorepo** | `pnpm` Workspaces | `packages/shared`, `packages/core`, `apps/web` |
| **Platform Deployment** | **Vercel** (Unified Next.js Project) | 1 project Vercel; Route Handlers memakai `export const runtime = 'nodejs'` |
| **Runtime & Bahasa** | Node.js 22 LTS + TypeScript 5.x (Strict) | ESM (`"type": "module"`), berbagi skema & tipe via `packages/shared` |
| **Backend Delivery Layer** | **Next.js App Router Route Handlers** | Thin HTTP adapter (`/api/v1/*`, `/api/webhooks/telegram`, `/api/cron/*`) yang memanggil `packages/core` |
| **Telegram Adapter** | **grammY** (`webhookCallback(..., 'std/http')`) | Mode webhook di production Vercel; skrip polling lokal untuk development |
| **ORM & Database** | **Drizzle ORM** (`drizzle-orm/neon-serverless`) + **Neon Serverless PostgreSQL** | Driver `@neondatabase/serverless` (`Pool` via WebSocket) untuk transaksi penuh (`SELECT ... FOR UPDATE`) |
| **Autentikasi & Keamanan** | `@node-rs/argon2` (Argon2id) + JWT (`jose`) + Refresh Token DB | Access Token pendek (15m) + Opaque Refresh Token (30 hari) di cookie `HttpOnly` same-origin |
| **Frontend Web** | **Next.js (App Router)** + React + Tailwind CSS + `shadcn/ui` | *Mobile-first*, data fetching dengan TanStack Query, grafik tren dengan Recharts (Phase 2) |
| **Scheduler / Cron (Phase 2)** | HTTP Cron (`/api/cron/*` + `CRON_SECRET`) | Dipicu external cron gratis per jam untuk **Vercel Hobby**; siap pakai `vercel.json` jika upgrade ke Pro |
| **Testing** | **Vitest** | Unit test domain murni (*in-memory*) + integration test PostgreSQL / route handlers |

---

## 3. Architectural Decision Records (ADRs)

### ADR-01: Unified Next.js App Router + `packages/core` di Vercel
* **Keputusan:** Menjalankan Web UI dan seluruh backend endpoint (`/api/v1/*`, `/api/webhooks/telegram`, `/api/cron/*`) dalam **satu proyek Next.js di Vercel**, sambil memisahkan seluruh logika bisnis ke package terpisah **`packages/core`**.
* **Alasan:** Menghilangkan kompleksitas CORS, sinkronisasi 2 deployment Vercel, serta konfigurasi cookie lintas domain. Dengan memisahkan *Core Domain* dan *Use Cases* ke `packages/core`, Route Handlers Next.js hanyalah *thin delivery adapter*—jika ke depan butuh worker/server standalone terpisah, `packages/core` bisa dipanggil langsung tanpa menulis ulang logika bisnis. Semua API & webhook wajib menetapkan `export const runtime = 'nodejs'` (bukan Edge) agar kompatibel penuh dengan `@node-rs/argon2` dan driver TCP/WebSocket PostgreSQL.

### ADR-02: Neon Serverless PostgreSQL (`@neondatabase/serverless`) + Drizzle ORM Sejak MVP
* **Keputusan:** Langsung menggunakan **Neon Serverless PostgreSQL** sejak Phase 1 (MVP) alih-alih file SQLite lokal, dengan adapter **`drizzle-orm/neon-serverless`** dan **`@neondatabase/serverless` (`Pool` WebSocket)**.
* **Alasan:** Filesystem Vercel Serverless bersifat *ephemeral* dan *read-only* sehingga penyimpanan file lokal tidak persisten antar *cold start*. Menggunakan Neon sejak awal memberikan tipe native PostgreSQL (`UUID`, `TIMESTAMPTZ`, `NUMERIC(6,2)`, `BIGINT`), *row-level locking* lintas instance, fitur *database branching*, serta menghapus kebutuhan migrasi DB di Phase 3. Dipilih `Pool` WebSocket alih-alih `drizzle-orm/neon-http` (*one-shot HTTP*) agar `PgUnitOfWork` dapat menjalankan transaksi multi-statement + `SELECT ... FOR UPDATE`.

### ADR-03: Strategi Autentikasi Hybrid Same-Origin
* **Keputusan:** Web menggunakan **Access Token (JWT, 15 menit)** + **Opaque Refresh Token (30 hari)** yang disimpan sebagai hash di tabel `refresh_tokens` dan dikirim via cookie `HttpOnly; Secure; SameSite=Lax`.
* **Alasan:** Berjalan *same-origin* di bawah satu domain Vercel sehingga cookie `HttpOnly` bebas isu blokir *third-party cookie* di browser mobile (Safari iOS/Chrome). Tetap mendukung pencabutan sesi instan (*logout*, *token reuse detection*) dan siap untuk klien eksternal di masa depan. Pendaftaran publik dikendalikan lewat `REGISTRATION_ENABLED`.

### ADR-04: Serverless Concurrency & Row Locking (`PgUnitOfWork`)
* **Keputusan:** Mengimplementasikan `IUnitOfWork` menggunakan transaksi SQL PostgreSQL dengan penguncian baris eksplisit: `SELECT id FROM vehicles WHERE id = $1 FOR UPDATE`.
* **Alasan:** Di lingkungan serverless Vercel, beberapa invocation bisa berjalan paralel pada container berbeda sehingga mutex *in-memory* tidak lagi efektif. Penguncian baris pada level PostgreSQL menjamin rekalkulasi berantai `FuelChainRecalculator` dan pembaruan `current_odometer` untuk satu motor tetap berjalan serial tanpa *race condition*.

### ADR-05: Strategi Webhook & Cron untuk Vercel Hobby (Free)
* **Keputusan:**
  1. Handler `POST /api/webhooks/telegram` wajib me-`await` seluruh transaksi database dan pengiriman balasan `sendMessage` sebelum mengembalikan `200 OK` (menghindari pemutusan proses oleh runtime serverless setelah response terkirim).
  2. Cron Phase 2 diekspos melalui endpoint HTTP `/api/cron/reminders` dan `/api/cron/cleanup` yang dilindungi header `Authorization: Bearer <CRON_SECRET>`.
* **Alasan:** Paket **Vercel Hobby (Free)** membatasi jadwal Cron native (maksimal harian/terbatas), sedangkan kebutuhan *Proactive Reminder* berdasarkan `user.timezone` & `reminder_hour` harus berjalan **setiap jam**. Dengan pola HTTP Cron + `CRON_SECRET`, di Vercel Hobby endpoint dapat dipicu tiap jam lewat layanan external cron gratis (`cron-job.org`, GitHub Actions, atau Upstash QStash), dan cukup menambahkan `vercel.json` jika suatu saat beralih ke Vercel Pro.

---

## 4. Topologi Deployment Vercel & Konfigurasi

### 4.1. Topologi Production (Vercel + Neon Serverless PostgreSQL)

```text
Pengguna (Browser / HP) ──(HTTPS :443)──┐
                                        ├──► [ Vercel Edge Network & Routing ]
Telegram Bot API ──(HTTPS Webhook)──────┤           │
                                        │           ├──► [ Next.js UI Pages (App Router) ]
External Cron / Vercel Cron ────────────┘           │
  (Bearer CRON_SECRET)                              └──► [ Next.js Route Handlers (Node.js Runtime) ]
                                                         (/api/v1/*, /api/webhooks/telegram, /api/cron/*)
                                                                    │
                                                                    ▼
                                                         [ packages/core (Use Cases & Domain) ]
                                                                    │
                                                                    ▼
                                                         [ Neon Serverless PostgreSQL ]
```

* **HTTPS Otomatis:** Vercel menyediakan sertifikat TLS `:443` otomatis sehingga Telegram Webhook dapat langsung didaftarkan ke `https://<domain-anda>/api/webhooks/telegram` tanpa Reverse Proxy tambahan.
* **Development Lokal:** Jalankan `pnpm dev` pada Next.js, arahkan ke **Neon branch `dev`** (atau PostgreSQL lokal), serta jalankan skrip polling bot lokal (`TELEGRAM_MODE=polling`) agar tidak perlu membuka tunnel saat pengembangan di laptop.

### 4.2. Environment Variables Vercel (`.env`)

| Variabel | Wajib | Default / Contoh | Keterangan |
| --- | --- | --- | --- |
| `NODE_ENV` | Ya | `production` | `development` \| `test` \| `production` |
| `APP_PUBLIC_URL` | Ya | `https://jejakodo.vercel.app` | Base URL publik Web App (diambil otomatis atau set eksplisit untuk link/redirect) |
| `DATABASE_URL` | Ya | `postgres://...ep-xxx-pooler.../neondb?sslmode=require` | Connection string Neon **pooled** (`-pooler`) untuk `@neondatabase/serverless` `Pool` |
| `DIRECT_DATABASE_URL` | Ya | `postgres://...ep-xxx.../neondb?sslmode=require` | Connection string Neon **direct / unpooled** (atau `DATABASE_URL_UNPOOLED` dari integrasi Vercel–Neon) untuk `drizzle-kit migrate` |
| `REGISTRATION_ENABLED` | Ya | `true` | Set `false` setelah akun personal selesai dibuat (mode tertutup) |
| `JWT_ACCESS_SECRET` | Ya | *(min 32 byte random)* | Secret penandatangan JWT Access Token |
| `JWT_ACCESS_TTL_SECONDS` | Tidak | `900` | Masa berlaku Access Token (15 menit) |
| `REFRESH_TOKEN_TTL_DAYS` | Tidak | `30` | Masa berlaku Refresh Token |
| `COOKIE_SECURE` | Tidak | `true` | Set `false` hanya saat dev `http://localhost:3000` |
| `TELEGRAM_MODE` | Ya | `webhook` | `webhook` (Vercel production) \| `polling` (dev lokal) |
| `TELEGRAM_BOT_TOKEN` | Ya | `123456:ABC...` | Token dari `@BotFather` |
| `TELEGRAM_BOT_USERNAME` | Ya | `JejakOdoBot` | Username bot (tanpa `@`) untuk menyusun deep-link |
| `TELEGRAM_WEBHOOK_SECRET` | Kondisional | *(min 32 byte random)* | Wajib jika `TELEGRAM_MODE=webhook`; dicek via `X-Telegram-Bot-Api-Secret-Token` |
| `CRON_SECRET` | Ya (Phase 2) | *(min 32 byte random)* | Bearer token rahasia untuk otorisasi endpoint `/api/cron/*` |
| `RATE_LIMIT_STORE` | Tidak | `postgres` | `postgres` (default MVP) \| `upstash` (Phase 3 jika skala besar) |

### 4.3. Strategi Backup & Branching Database (Neon)

* **Neon Point-in-Time Restore (PITR) & Snapshots:** Manfaatkan fitur *restore history / time travel* bawaan Neon untuk memulihkan data sebelum kesalahan migrasi atau penghapusan tak disengaja.
* **Neon Database Branching:** Gunakan branch `main` untuk Production, branch otomatis/terpisah untuk **Preview Deployment Vercel** (menguji migrasi Drizzle sebelum merge ke `main`), dan branch `dev` untuk pengembangan lokal.
* **Backup Manual Berkala:** Jalankan `pg_dump "$DIRECT_DATABASE_URL" --format=custom --file=jejakodo.dump` secara berkala (atau via GitHub Actions) sebagai cadangan *off-site*.
