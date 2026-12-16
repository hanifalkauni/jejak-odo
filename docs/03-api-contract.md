# 03. REST API Contract (`/api/v1`)

Dokumen ini mendefinisikan kontrak HTTP REST API yang dikonsumsi oleh Web Frontend (`apps/web`) serta siap dipakai untuk integrasi klien masa depan (Mobile App). Semua payload divalidasi menggunakan skema `Zod` dari `packages/shared`.

---

## 1. Konvensi Umum

* **Base URL:** `/api/v1` same-origin pada domain Next.js Vercel (selain webhook Telegram di `/api/webhooks/telegram` dan internal cron di `/api/cron/*`).
* **Runtime Vercel:** Seluruh Route Handlers memakai `export const runtime = 'nodejs'`.
* **Format Content-Type:** `application/json; charset=utf-8`.
* **Autentikasi:**
  * Header `Authorization: Bearer <access_token>` (JWT 15 menit).
  * Refresh Token disimpan di cookie `jejakodo_rt` (`HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`).
  * Seluruh endpoint ber-prefix `/vehicles/:vehicleId/...` memverifikasi kepemilikan `vehicle.user_id === currentUser.id` (jika tidak cocok, kembalikan `404 VEHICLE_NOT_FOUND` agar tidak membocorkan eksistensi ID milik user lain).
* **Format Response Sukses:**
  ```json
  {
    "data": { },
    "meta": { "page": 1, "limit": 20, "total": 142 }
  }
  ```
* **Format Response Error:**
  ```json
  {
    "error": {
      "code": "ODOMETER_MONOTONIC_VIOLATION",
      "message": "Odometer (25.100 km) tidak boleh lebih kecil dari log sebelumnya (25.250 km) pada 2026-12-10.",
      "details": { "previousOdometer": 25250, "previousLoggedAt": "2026-12-10T08:30:00.000Z" }
    }
  }
  ```
* **Pagination:** Parameter query `page` (default `1`) dan `limit` (default `20`, max `100`).
* **Rate Limiting (Serverless-Safe):** Diterapkan lewat port `IRateLimiter` (Vercel WAF / PostgreSQL token-bucket di MVP, opsional Upstash Redis di Phase 3):
  * `/auth/login` & `/auth/register`: max `10` request / menit per IP.
  * `/me/telegram/link-token`: max `5` request / 10 menit per user.
  * Endpoint mutasi umum: max `60` request / menit per user.
* **Idempotensi Request:** Dukungan header `Idempotency-Key` (UUID) pada endpoint `POST` Web dijadwalkan untuk **Phase 2/3** (pada MVP Web menggunakan proteksi UI *disable-on-submit*, sementara idempotensi wajib MVP ditangani pada webhook Telegram via `telegram_processed_updates`).

---

## 2. System & Auth Endpoints

### `GET /health`
* **Auth:** Publik.
* **Response `200`:**
  ```json
  { "data": { "status": "ok", "db": "connected", "version": "1.3.0" } }
  ```

### `POST /auth/register`
* **Auth:** Publik (dikontrol `REGISTRATION_ENABLED`).
* **Request Body:**
  ```json
  { "name": "Hanif", "email": "hanif@example.com", "password": "StrongPassword123!", "timezone": "Asia/Jakarta" }
  ```
* **Response `201`:** Mengembalikan profil `user` + `accessToken` dan men-set cookie `jejakodo_rt`.
* **Error:** `403 REGISTRATION_DISABLED` jika `REGISTRATION_ENABLED=false`; `409 EMAIL_ALREADY_EXISTS`; `400 VALIDATION_ERROR`.

### `POST /auth/login`
* **Auth:** Publik.
* **Request Body:** `{ "email": "hanif@example.com", "password": "StrongPassword123!" }`
* **Response `200`:**
  ```json
  {
    "data": {
      "accessToken": "eyJhbGci...",
      "user": { "id": "019...", "name": "Hanif", "email": "hanif@example.com", "defaultVehicleId": null, "timezone": "Asia/Jakarta" }
    }
  }
  ```
* **Error:** `401 AUTH_INVALID_CREDENTIALS`, `429 RATE_LIMITED`.

### `POST /auth/refresh`
* **Auth:** Cookie `jejakodo_rt`.
* **Perilaku:** Memvalidasi hash token di `refresh_tokens`, melakukan **token rotation** (token lama dicabut, token baru diterbitkan). Jika token yang sudah dicabut dipakai ulang (*token reuse detection*), cabut seluruh sesi aktif user tersebut.
* **Response `200`:** `{ "data": { "accessToken": "eyJhbGci..." } }` + cookie baru.
* **Error:** `401 AUTH_REFRESH_INVALID`.

### `POST /auth/logout`
* **Auth:** Cookie `jejakodo_rt` / Bearer JWT.
* **Response `204`:** Menghapus cookie & menandai `revoked_at` di DB.

---

## 3. Profile, Settings & Telegram Linking

### `GET /me`
* **Auth:** Bearer JWT.
* **Response `200`:**
  ```json
  {
    "data": {
      "id": "019...",
      "name": "Hanif",
      "email": "hanif@example.com",
      "defaultVehicleId": "019...",
      "timezone": "Asia/Jakarta",
      "currency": "IDR",
      "distanceUnit": "KM",
      "reminderHour": 8,
      "anomalyMinKmpl": 8,
      "anomalyMaxKmpl": 100,
      "telegramLinked": true,
      "telegramUsername": "hanif_rider"
    }
  }
  ```

### `PATCH /me`
* **Auth:** Bearer JWT.
* **Request Body (parsial):**
  ```json
  {
    "name": "Hanif",
    "timezone": "Asia/Jakarta",
    "reminderHour": 7,
    "defaultVehicleId": "019...",
    "anomalyMinKmpl": 10,
    "anomalyMaxKmpl": 90
  }
  ```
* **Response `200`:** Data profil terbaru. Validasi bahwa `defaultVehicleId` milik user dan `is_archived = false`.

### `GET /me/telegram`
* **Auth:** Bearer JWT.
* **Response `200`:** `{ "data": { "linked": true, "telegramUsername": "hanif_rider", "telegramChatIdMasked": "******4321" } }`

### `POST /me/telegram/link-token`
* **Auth:** Bearer JWT.
* **Perilaku:** Membatalkan token pending sebelumnya milik user, lalu membuat token baru (TTL **10 menit**).
* **Response `201`:**
  ```json
  {
    "data": {
      "deepLinkUrl": "https://t.me/JejakOdoBot?start=8f4a21c9...",
      "shortCode": "JO-7K9P2A",
      "expiresAt": "2026-12-15T05:28:28.000Z"
    }
  }
  ```

### `DELETE /me/telegram`
* **Auth:** Bearer JWT.
* **Perilaku:** Menghapus `telegram_chat_id`, `telegram_username`, serta sesi aktif di `telegram_sessions`.
* **Response `204`**.

---

## 4. Vehicles & Onboarding

### `GET /vehicles`
* **Auth:** Bearer JWT. Query: `?includeArchived=false`.
* **Response `200`:** Daftar motor beserta `isDefault: boolean`, `effectiveCurrentOdo`, dan ringkasan status komponen terburuk.

### `POST /vehicles`
* **Auth:** Bearer JWT.
* **Perilaku:** Membuat motor baru, melakukan **auto-seeding** `maintenance_items` sesuai `type` & `coolingType` (berstatus `UNINITIALIZED`), otomatis mengisi `users.default_vehicle_id` jika masih `null`, serta opsional mencatat `initialOilChange` sekaligus di satu transaksi.
* **Catatan `initialOilChange`:** `initialOilChange.odometer <= initialOdometer` diperbolehkan (menggambarkan oli yang terakhir diganti sebelum pendaftaran motor di sistem). `servicedAt` menerima ISO-8601 timestamp atau tanggal `YYYY-MM-DD` (dinormalisasi ke UTC).
* **Request Body:**
  ```json
  {
    "name": "Vixion Harian",
    "brand": "Yamaha",
    "model": "Vixion R",
    "year": 2018,
    "plateNumber": "B 1234 XYZ",
    "type": "SPORT_MANUAL",
    "coolingType": "LIQUID_COOLED",
    "tankCapacity": 11.0,
    "initialOdometer": 20000,
    "initialOilChange": {
      "odometer": 19500,
      "servicedAt": "2026-11-15",
      "oilBaseType": "FULL_SYNTHETIC",
      "brandOrSpec": "Yamalube Super Sport 10W-40"
    }
  }
  ```
* **Response `201`:** Objek `vehicle` + daftar `seededItemsCount`.

### `GET /vehicles/:vehicleId`
* **Auth:** Bearer JWT.
* **Response `200`:** Detail profil motor + odometer snapshot (`initialOdometer`, `currentOdometer`, `odometerOffset`, `effectiveCurrentOdo`).

### `PATCH /vehicles/:vehicleId`
* **Auth:** Bearer JWT.
* **Request Body:** Field editable (`name`, `brand`, `model`, `year`, `plateNumber`, `coolingType`, `tankCapacity`).
* **Response `200`:** Profil motor terbaru.

### `POST /vehicles/:vehicleId/set-default`
* **Auth:** Bearer JWT.
* **Perilaku:** Mengatur motor ini sebagai `users.default_vehicle_id` (motor aktif untuk Telegram & Web). Menolak jika `is_archived = true`.
* **Response `200`**.

### `POST /vehicles/:vehicleId/archive`
* **Auth:** Bearer JWT.
* **Request Body:** `{ "archived": true }`
* **Perilaku:** Jika motor yang diarsipkan sedang menjadi `default_vehicle_id`, otomatis memindahkan `default_vehicle_id` ke motor aktif lain yang tersisa (atau `null` jika habis).
* **Response `200`**.

### `DELETE /vehicles/:vehicleId`
* **Auth:** Bearer JWT.
* **Perilaku:** Hapus permanen motor beserta seluruh log terkait (*cascade*) + fallback `default_vehicle_id`.
* **Response `204`**.

### `POST /vehicles/:vehicleId/odometer-resets` *(Phase 2)*
* **Auth:** Bearer JWT.
* **Request Body:** `{ "previousOdometer": 42000, "newOdometer": 0, "resetAt": "2026-12-15T04:00:00.000Z", "notes": "Ganti spidometer digital" }`
* **Perilaku:** Menambah `vehicles.odometer_offset += (previousOdometer - newOdometer)`, memperbarui `current_odometer = newOdometer`, dan mencatat `odometer_resets`.
* **Response `201`**.

---

## 5. Fuel Logs

### `GET /vehicles/:vehicleId/fuel-logs`
* **Auth:** Bearer JWT.
* **Query Params:** `page`, `limit`, `from` (ISO date), `to` (ISO date), `status` (`BASELINE|CALCULATED|ACCUMULATING|ESTIMATED|VOID_CHAIN`).
* **Response `200`:** Daftar `fuel_logs` urut terbaru (`logged_at DESC, effective_odometer DESC, created_at DESC`).

### `POST /vehicles/:vehicleId/fuel-logs`
* **Auth:** Bearer JWT.
* **Request Body:**
  ```json
  {
    "odometer": 25400,
    "liters": 4.2,
    "totalCost": 55000,
    "pricePerLiter": null,
    "fuelType": "Pertamax",
    "isFull": true,
    "isReserveMarker": false,
    "missedPrevious": false,
    "loggedAt": "2026-12-15T05:10:00.000Z",
    "notes": "SPBU Kuningan",
    "confirmWarnings": false
  }
  ```
* **Aturan Validasi & Soft Warning:**
  * Jika `liters` tidak dikirim, wajib ada `totalCost` dan `pricePerLiter` (keduanya $> 0$), lalu `liters = round(totalCost / pricePerLiter, 2)`.
  * Jika `liters > vehicle.tank_capacity` dan `confirmWarnings === false`, server mengembalikan **HTTP `422`** dengan `code: "TANK_CAPACITY_WARNING"` agar UI meminta konfirmasi user lalu mengirim ulang dengan `confirmWarnings: true`.
  * Jika melanggar aturan monotonik terhadap log sebelum/sesudahnya, server mengembalikan **HTTP `422`** dengan `code: "ODOMETER_MONOTONIC_VIOLATION"`.
* **Response `201`:**
  ```json
  {
    "data": {
      "fuelLog": {
        "id": "019...",
        "odometer": 25400,
        "effectiveOdometer": 25400,
        "liters": 4.2,
        "totalCost": 55000,
        "isFull": true,
        "calculationStatus": "CALCULATED",
        "kmPerLiter": 46.43,
        "costPerKm": 282,
        "loggedAt": "2026-12-15T05:10:00.000Z"
      },
      "warnings": [],
      "reactiveReminders": [
        { "maintenanceItemId": "019...", "name": "Oli Mesin", "status": "WARNING", "kmRemaining": 180, "daysRemaining": 21 }
      ]
    }
  }
  ```
  *(Catatan: Jika hasil `kmPerLiter` di luar `[anomalyMinKmpl, anomalyMaxKmpl]`, log tetap tersimpan namun `warnings` berisi `"CONSUMPTION_ANOMALY"` agar UI menampilkan banner opsi edit atau tandai `missedPrevious`.)*

### `PATCH /vehicles/:vehicleId/fuel-logs/:logId`
* **Auth:** Bearer JWT.
* **Perilaku:** Mengubah field log BBM, memvalidasi urutan monotonik pada posisi barunya, menjalankan `FuelChainRecalculator`, dan menyinkronkan ulang `vehicles.current_odometer`.
* **Response `200`:** Log terbaru + status ringkas hasil rekalkulasi.

### `DELETE /vehicles/:vehicleId/fuel-logs/:logId`
* **Auth:** Bearer JWT.
* **Perilaku:** Menghapus log, menjalankan `FuelChainRecalculator` pada rantai terkait, dan menyinkronkan ulang `vehicles.current_odometer`.
* **Response `200`:** `{ "data": { "deletedId": "019...", "newCurrentOdometer": 25205 } }`.

---

## 6. Maintenance Items, Logs & Service Sessions

### `GET /vehicles/:vehicleId/maintenance-items`
* **Auth:** Bearer JWT. Query: `?includeInactive=false`.
* **Response `200`:** Mengembalikan daftar item beserta hasil evaluasi real-time dari `MaintenanceEvaluator`:
  ```json
  {
    "data": [
      {
        "id": "019...",
        "name": "Oli Mesin",
        "category": "OIL",
        "actionType": "REPLACE",
        "currentOilBaseType": "FULL_SYNTHETIC",
        "intervalKm": 3500,
        "intervalMonths": 5,
        "lastServiceOdo": 22000,
        "lastServiceDate": "2026-09-01",
        "nextDueOdo": 25500,
        "nextDueDate": "2027-02-01",
        "kmTraveled": 3400,
        "kmRemaining": 100,
        "daysRemaining": 48,
        "healthStatus": "WARNING",
        "isSnoozed": false,
        "snoozedUntil": null,
        "isActive": true
      }
    ]
  }
  ```

### `POST /vehicles/:vehicleId/maintenance-items`
* **Auth:** Bearer JWT.
* **Perilaku:** Menambah komponen kustom (`is_custom = true`). Minimal salah satu dari `intervalKm`, `intervalMonths`, atau `intervalOilCycles` wajib diisi.
* **Response `201`**.

### `PATCH /vehicles/:vehicleId/maintenance-items/:itemId`
* **Auth:** Bearer JWT.
* **Perilaku:** Ubah `name`, `actionType` (`REPLACE` | `SERVICE`, misal mengubah Filter Udara antara ganti dan cuci), `intervalKm`, `intervalMonths`, `intervalOilCycles`, `warningKmOverride`, `warningDaysOverride`, `isCustomIntervalLocked`, atau `isActive` (mute/unmute). Perubahan `intervalKm` atau `intervalMonths` otomatis menghitung ulang `next_due_odo` / `next_due_date` bila `last_service_*` sudah terisi.
* **Response `200`**.

### `POST /vehicles/:vehicleId/maintenance-items/:itemId/snooze`
* **Auth:** Bearer JWT.
* **Request Body:** `{ "days": 7 }` (default `7`, rentang `0..30`). Mengirim `days: 0` (atau `DELETE /vehicles/:vehicleId/maintenance-items/:itemId/snooze`) membatalkan *snooze* lebih awal (`snoozed_until = null`).
* **Response `200`:** Mengisi `snoozed_until = now + days` (atau `null` jika dibatalkan).

### `GET /vehicles/:vehicleId/maintenance-logs`
* **Auth:** Bearer JWT. Query: `page`, `limit`, `maintenanceItemId`.
* **Response `200`:** Riwayat log servis urut terbaru.

### `POST /vehicles/:vehicleId/maintenance-logs`
* **Auth:** Bearer JWT.
* **Request Body:**
  ```json
  {
    "maintenanceItemId": "019...",
    "odometer": 25450,
    "servicedAt": "2026-12-15T06:00:00.000Z",
    "cost": 85000,
    "oilBaseType": "FULL_SYNTHETIC",
    "brandOrSpec": "Motul 5100 10W-40",
    "updateIntervalToPreset": true,
    "notes": "Ganti rutin"
  }
  ```
* **Perilaku:**
  * Jika item bertipe `OIL`, inkremen `oil_cycles_since_last` pada item lain yang memakai `interval_oil_cycles` (seperti Filter Oli).
  * Jika item adalah Filter Oli (atau punya `interval_oil_cycles`), reset `oil_cycles_since_last = 0`.
  * Memperbarui `last_service_*`, `next_due_*`, mereset `snoozed_until = null` & `last_notified_status = null`, dan menyinkronkan `current_odometer` bila lebih tinggi.
* **Response `201`**.

### `POST /vehicles/:vehicleId/service-sessions` *(Phase 2)*
* **Auth:** Bearer JWT.
* **Request Body:**
  ```json
  {
    "odometer": 25450,
    "servicedAt": "2026-12-15T06:00:00.000Z",
    "workshopName": "Bengkel Resmi Yamaha",
    "laborCost": 35000,
    "notes": "Servis berkala",
    "items": [
      { "maintenanceItemId": "019_oli", "cost": 85000, "oilBaseType": "FULL_SYNTHETIC", "brandOrSpec": "Yamalube" },
      { "maintenanceItemId": "019_filter", "cost": 25000, "brandOrSpec": "OEM" }
    ]
  }
  ```
* **Response `201`:** Menyimpan 1 `service_sessions` + N `maintenance_logs` secara atomik.

### `PATCH /vehicles/:vehicleId/maintenance-logs/:logId` & `DELETE /vehicles/:vehicleId/maintenance-logs/:logId`
* **Auth:** Bearer JWT.
* **Perilaku:** Mengubah atau menghapus log servis, memicu **rollback** `last_service_odo`, `last_service_date`, `next_due_*`, serta `current_oil_base_type` (atau kembali `UNINITIALIZED` jika log habis), menghitung ulang `oil_cycles_since_last` secara deterministik bila log yang dimutasi adalah log ganti oli, dan menyinkronkan ulang `vehicles.current_odometer`.
* **Response `200`**.

---

## 7. Dashboard & Analytics

### `GET /vehicles/:vehicleId/dashboard`
* **Auth:** Bearer JWT.
* **Response `200`:**
  ```json
  {
    "data": {
      "vehicle": { "id": "019...", "name": "Vixion Harian", "currentOdometer": 25400, "effectiveCurrentOdo": 25400 },
      "fuelMetrics": {
        "actual": {
          "overallAvgKmpl": 45.82,
          "last30DaysAvgKmpl": 46.43,
          "lastFillKmpl": 46.43,
          "avgCostPerKm": 282
        },
        "estimated": {
          "overallAvgKmpl": null
        }
      },
      "monthlySummary": {
        "month": "2026-12",
        "totalFuelLiters": 12.5,
        "totalFuelCost": 162500,
        "totalMaintenanceCost": 85000,
        "totalSpend": 247500
      },
      "topMaintenanceAlerts": []
    }
  }
  ```

### `GET /vehicles/:vehicleId/analytics/fuel-trend` *(Phase 2)*
* **Auth:** Bearer JWT. Query: `?range=30d|90d|1y|all`.
* **Response `200`:** Array titik grafik `{ loggedAt, odometer, kmPerLiter, costPerKm, status }` yang memisahkan `CALCULATED` (`AKTUAL`) vs `ESTIMATED` (`ESTIMASI`).

### `GET /vehicles/:vehicleId/analytics/expenses` *(Phase 2)*
* **Auth:** Bearer JWT. Query: `?months=6`.
* **Response `200`:** Agregasi bulanan `{ month, fuelCost, maintenanceCost, totalCost }` + `tcoTotal` motor.

---

## 8. Internal Cron Endpoints (`/api/cron/*` — Phase 2)

Karena deployment berada di **Vercel Serverless** (khususnya paket **Hobby/Free** yang tidak mendukung Cron tiap jam secara native), tugas terjadwal diekspos sebagai HTTP endpoint yang aman.

* **Otorisasi Wajib:** Header `Authorization: Bearer <CRON_SECRET>` diverifikasi dengan `crypto.timingSafeEqual`. Request tanpa token valid ditolak dengan `401 CRON_UNAUTHORIZED`.
* **Pemicu Vercel Hobby:** Gunakan layanan external cron gratis (misal `cron-job.org`, GitHub Actions schedule, atau Upstash QStash) untuk memanggil endpoint tiap jam (`0 * * * *`).
* **Pemicu Vercel Pro (Opsional):** Cukup tambahkan konfigurasi `crons` pada `vercel.json`:
  ```json
  {
    "crons": [
      { "path": "/api/cron/reminders", "schedule": "0 * * * *" },
      { "path": "/api/cron/cleanup", "schedule": "0 3 * * *" }
    ]
  }
  ```

### `GET` / `POST /api/cron/reminders`
* **Auth:** `Bearer CRON_SECRET`.
* **Perilaku:** Menjalankan `ProactiveReminderJob` untuk seluruh user yang sedang memasuki `user.reminder_hour` pada `user.timezone` masing-masing.
* **Response `200`:** `{ "data": { "processedUsers": 3, "notificationsSent": 1 } }`

### `GET` / `POST /api/cron/cleanup`
* **Auth:** `Bearer CRON_SECRET`.
* **Perilaku:** Membersihkan baris kedaluwarsa di `telegram_link_tokens`, `telegram_sessions`, `refresh_tokens` (revoked/expired > 7 hari), `telegram_processed_updates` (> 7 hari), dan `rate_limit_buckets` (`reset_at < NOW()`).
* **Response `200`:** `{ "data": { "deletedTokens": 4, "deletedSessions": 2, "deletedUpdates": 150, "deletedRateLimits": 28 } }`

---

## 9. Katalog Kode Error Standar

| HTTP Status | Error Code | Keterangan |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Input gagal validasi skema `Zod` (sertakan field error di `details`) |
| `401` | `AUTH_UNAUTHORIZED` | Token JWT hilang, tidak valid, atau kedaluwarsa |
| `401` | `AUTH_INVALID_CREDENTIALS` | Email atau password salah |
| `401` | `AUTH_REFRESH_INVALID` | Refresh token tidak ditemukan, dicabut, atau kedaluwarsa |
| `401` | `CRON_UNAUTHORIZED` | Header `Authorization: Bearer <CRON_SECRET>` pada `/api/cron/*` tidak valid |
| `403` | `REGISTRATION_DISABLED` | Pendaftaran publik ditutup (`REGISTRATION_ENABLED=false`) |
| `404` | `VEHICLE_NOT_FOUND` | Motor tidak ada atau bukan milik user saat ini |
| `404` | `RESOURCE_NOT_FOUND` | Log BBM/servis atau komponen tidak ditemukan |
| `409` | `EMAIL_ALREADY_EXISTS` | Email sudah terdaftar |
| `409` | `TELEGRAM_ALREADY_LINKED` | Akun Telegram atau akun JejakOdo sudah tertaut |
| `422` | `TANK_CAPACITY_WARNING` | Input liter melebihi `tank_capacity` dan `confirmWarnings` belum `true` |
| `422` | `ODOMETER_MONOTONIC_VIOLATION` | Odometer lebih kecil dari log sebelumnya atau lebih besar dari log sesudahnya |
| `422` | `INVALID_LINK_TOKEN` | Token penautan Telegram kedaluwarsa (> 10 menit) atau sudah dipakai |
| `422` | `CANNOT_SET_ARCHIVED_DEFAULT` | Motor yang diarsipkan tidak bisa dijadikan motor aktif default |
| `429` | `RATE_LIMITED` | Melebihi batas permintaan pada endpoint sensitif |
