# Panduan Deployment Production — Vercel & Neon (`JejakOdo`)

Dokumen ini menjadi *runbook* langkah demi langkah untuk men-deploy **JejakOdo** ke **Vercel (Next.js App Router)** dengan **Neon Serverless PostgreSQL** dan mendaftarkan **Telegram Webhook HTTPS**.

---

## 1. Persiapan Neon Serverless PostgreSQL

1. Buka konsol **Neon** dan pilih project PostgreSQL Anda (disarankan region **Singapore / AWS `ap-southeast-1`** agar sejajar dengan region Vercel `sin1`).
2. Gunakan branch **`main`** untuk Production dan buat branch terpisah **`dev`** untuk pengembangan lokal (atau aktifkan **Neon Vercel Integration** agar Preview Deployment otomatis memakai branch terpisah).
3. Ambil dua jenis connection string dari dashboard Neon (**Connection Details**):
   - **`DATABASE_URL` (Pooled `-pooler`):** untuk runtime serverless Next.js (`@neondatabase/serverless` `Pool`).
   - **`DIRECT_DATABASE_URL` (Direct / Unpooled, tanpa `-pooler`):** untuk migrasi schema Drizzle (`drizzle-kit migrate`).
4. Pastikan migrasi production sudah diterapkan ke branch `main`:
   ```bash
   pnpm db:migrate
   ```

---

## 2. Konfigurasi Project Vercel

Repository ini menggunakan **pnpm monorepo** dengan konfigurasi siap pakai di [`vercel.json`](../vercel.json):
- **Framework Preset:** `Next.js`
- **Root Directory:** `apps/web`
- **Region Serverless:** `sin1` (Singapore)
- **Install Command:** `pnpm install`
- **Build Command:** `pnpm --filter @jejakodo/web build`
- **Output Directory:** `.next` *(default Next.js ketika Root Directory = `apps/web`)*

### Environment Variables (Vercel Dashboard &rarr; Project Settings &rarr; Environment Variables)

Pastikan secret minimal 32 karakter dibuat secara acak (mis. `openssl rand -hex 32` atau `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`):

| Variabel | Environment | Contoh / Nilai | Catatan Keamanan |
| --- | --- | --- | --- |
| `NODE_ENV` | Production | `production` | Wajib `production` |
| `APP_PUBLIC_URL` | Production | `https://jejakodo.vercel.app` | URL publik HTTPS tanpa slash di akhir |
| `REGISTRATION_ENABLED` | Production | `true` (awal) &rarr; `false` (opsional) | Set `false` setelah akun personal dibuat jika ingin mode tertutup |
| `DATABASE_URL` | All | `postgres://...ep-xxx-pooler.../neondb?sslmode=require` | Endpoint pooled Neon |
| `DIRECT_DATABASE_URL` | All | `postgres://...ep-xxx.../neondb?sslmode=require` | Endpoint direct Neon untuk migrasi |
| `JWT_ACCESS_SECRET` | All | *(>= 32 karakter acak)* | Rahasia JWT Access Token |
| `JWT_ACCESS_TTL_SECONDS` | All | `900` | TTL 15 menit |
| `REFRESH_TOKEN_TTL_DAYS` | All | `30` | Masa berlaku cookie refresh |
| `COOKIE_SECURE` | Production | `true` | Wajib `true` di HTTPS (`HttpOnly; Secure; SameSite=Lax`) |
| `TELEGRAM_MODE` | Production | `webhook` | Mode webhook untuk Vercel |
| `TELEGRAM_BOT_TOKEN` | All | *(Token dari `@BotFather`)* | Jangan pernah dicetak ke log |
| `TELEGRAM_BOT_USERNAME` | All | `JejakOdoBot` | Username bot tanpa `@` |
| `TELEGRAM_WEBHOOK_SECRET` | All | *(>= 32 karakter acak)* | Diverifikasi konstan-waktu pada `X-Telegram-Bot-Api-Secret-Token` |
| `CRON_SECRET` | All | *(>= 32 karakter acak)* | Disiapkan untuk Phase 2 (`/api/cron/*`) |
| `RATE_LIMIT_STORE` | All | `postgres` | Menggunakan tabel `rate_limit_buckets` di Neon |

---

## 3. Registrasi Telegram Webhook HTTPS

Setelah deployment Vercel Production berstatus **Ready**:

1. Pastikan di `.env` lokal sementara (atau shell env saat menjalankan CLI) variabel `APP_PUBLIC_URL` sudah mengarah ke domain HTTPS Vercel Anda (contoh: `https://jejakodo.vercel.app`), `TELEGRAM_BOT_TOKEN` terisi, dan `TELEGRAM_WEBHOOK_SECRET` sama persis dengan Environment Variable Vercel.
2. Daftarkan webhook ke Telegram Bot API:
   ```bash
   pnpm bot:webhook:set
   ```
3. Periksa status webhook aktif di Telegram:
   ```bash
   pnpm bot:webhook:info
   ```
   Pastikan `url` terisi `https://<domain-vercel>/api/webhooks/telegram`, `pending_update_count` bernilai `0`, dan `last_error_message` bernilai `null`.
4. *(Jika suatu saat ingin kembali memakai polling lokal `pnpm bot:dev`, hapus webhook dulu dengan `pnpm bot:webhook:delete`.)*

---

## 4. Checklist Verifikasi Pasca-Deploy (*Smoke Test*)

1. **Database & Runtime Health:** Buka `https://<domain-vercel>/api/v1/health` &rarr; harus mengembalikan HTTP `200` dengan `{ "data": { "status": "ok", "db": "connected" } }`.
2. **Security Headers & Cookie Flags:**
   - Periksa response header `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, serta `Cache-Control: no-store, max-age=0` pada `/api/*`.
   - Login di Web &rarr; pastikan cookie `jejakodo_rt` berflag `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api/v1/auth`.
3. **Alur End-to-End MVP:**
   - Buka `/register` (atau `/login`) &rarr; selesaikan `/onboarding` (tambah motor pertama + generate kode tautan Telegram).
   - Kirim `/link <KODE>` di Telegram &rarr; bot membalas sambutan dan motor aktif.
   - Uji `/bensin 25400 4.2 55k`, cek hasil di `/dashboard` & `/fuel-logs`, lalu uji `/undo`.

---

## 5. Konfigurasi Scheduled Cron Jobs (`/api/cron/*`)

Endpoint cron dilindungi header `Authorization: Bearer <CRON_SECRET>` yang diverifikasi dengan `crypto.timingSafeEqual` (HTTP `401 CRON_UNAUTHORIZED` jika tidak cocok).

| Endpoint | Method | Jadwal Disarankan | Fungsi |
| --- | --- | --- | --- |
| `/api/cron/reminders` | `GET` / `POST` | Per jam (`0 * * * *`) | Mengirim pengingat proaktif Telegram untuk pengguna yang jam lokalnya (`user.timezone`) = `user.reminderHour` |
| `/api/cron/cleanup` | `GET` / `POST` | Harian (`0 3 * * *`) | Membersihkan `telegram_link_tokens`, `refresh_tokens`, `telegram_sessions`, `telegram_processed_updates`, dan `rate_limit_buckets` kedaluwarsa |

### Opsi A — Vercel Hobby (Gratis via External Cron)

Karena Vercel Hobby membatasi cron bawaan maksimal 1× per hari, gunakan layanan eksternal gratis seperti **cron-job.org** atau **GitHub Actions Schedule**:

1. **cron-job.org:** Buat 2 job dengan header HTTP:
   - `Authorization: Bearer <CRON_SECRET>`
   - Job 1: `GET https://<domain-vercel>/api/cron/reminders` — schedule `0 * * * *` (setiap jam).
   - Job 2: `GET https://<domain-vercel>/api/cron/cleanup` — schedule `0 3 * * *` (setiap hari pukul 03:00 UTC).
2. **GitHub Actions (alternatif):** Simpan secret `APP_PUBLIC_URL` dan `CRON_SECRET` di Repository Secrets, lalu jalankan workflow `schedule` yang memanggil `curl -fsS -X POST -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}" "${{ secrets.APP_PUBLIC_URL }}/api/cron/reminders"`.

### Opsi B — Vercel Pro (`vercel.json` Native Crons)

Jika suatu saat beralih ke Vercel Pro, tambahkan blok berikut di [`vercel.json`](../vercel.json) (Vercel otomatis menyertakan header `Authorization: Bearer $CRON_SECRET`):

```json
{
  "crons": [
    { "path": "/api/cron/reminders", "schedule": "0 * * * *" },
    { "path": "/api/cron/cleanup", "schedule": "0 3 * * *" }
  ]
}
```
