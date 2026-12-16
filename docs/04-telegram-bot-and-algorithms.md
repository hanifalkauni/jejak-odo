# 04. Telegram Bot Specification & Core Domain Algorithms

Dokumen ini merinci spesifikasi teknis adapter Telegram Bot (`grammY`) serta pseudocode deterministik untuk seluruh algoritma inti di lapisan *Core Domain*.

---

## Bagian A — Telegram Bot Webhook, Parser & State Machine

### 1. Kontrak Webhook (`POST /api/webhooks/telegram`)

1. **Runtime & Verifikasi Keamanan:** Route Handler Next.js berjalan di `export const runtime = 'nodejs'` menggunakan `grammY` (`webhookCallback(bot, 'std/http', { secretToken })`). Verifikasi header `X-Telegram-Bot-Api-Secret-Token` terhadap `TELEGRAM_WEBHOOK_SECRET` dilakukan dengan *constant-time comparison*; jika tidak cocok, balas `401 Unauthorized`.
2. **Idempotency Check:** Sebelum memproses `update`, cek `telegram_processed_updates` untuk `update.update_id`. Jika sudah ada, langsung balas `200 OK` tanpa memproses ulang. Simpan `update_id` dalam transaksi atau segera setelah *update* diterima.
3. **Aturan Vercel Serverless (`await` Wajib):** Seluruh transaksi database, rekalkulasi, dan panggilan Telegram `sendMessage` / `editMessageText` **wajib selesai di-`await`** sebelum Route Handler mengembalikan `200 OK`, agar runtime serverless tidak memutus eksekusi di tengah jalan.
4. **Resolusi Pengguna:**
   * Ekstrak `chat_id` dari `message.chat.id` atau `callback_query.message.chat.id`.
   * Untuk perintah selain `/start`, `/link`, dan `/help`: cari `users` berdasarkan `telegram_chat_id`. Jika belum tertaut, balas instruksi menautkan akun via Web App.
   * Untuk perintah motor (`/bensin`, `/oli`, `/servis`, `/status`): cek `user.default_vehicle_id`. Jika `null`, balas instruksi untuk mendaftarkan/mengaktifkan motor di Web App.
5. **Target Latensi:** $P_{95} < 1{,}5$ detik dari webhook masuk hingga `sendMessage` / `editMessageText` terkirim.

### 2. Sequence Diagram (`/bensin 25400 4,2 55k`)

```mermaid
sequenceDiagram
    actor Rider
    participant TG as Telegram API
    participant WH as Next.js Route (/api/webhooks/telegram)
    participant Parser as TelegramCommandParser
    participant UC as RecordFuelLogUseCase
    participant UoW as PgUnitOfWork (FOR UPDATE)
    participant Calc as FuelChainRecalculator
    participant Eval as MaintenanceEvaluator

    Rider->>TG: "/bensin 25400 4,2 55k"
    TG->>WH: POST /api/webhooks/telegram (Secret Header)
    WH->>WH: Verify secret & check update_id idempotency
    WH->>Parser: parseFuelCommand("/bensin 25400 4,2 55k")
    Parser-->>WH: ParsedFuelCommandDTO (odo=25400, liters=4.2, isFull=true, cost=55000)
    WH->>UC: execute(userId, vehicleId, dto, source="TELEGRAM")
    UC->>UoW: runInTransaction(lockVehicleId)
    UoW->>Calc: recalculate(vehicleId)
    Calc-->>UoW: status=CALCULATED, kmPerLiter=46.43, costPerKm=282
    UoW->>Eval: evaluateActiveItems(vehicleId, effectiveOdo)
    Eval-->>UoW: reactiveReminders (exclude snoozed)
    UoW-->>UC: commit & release row lock
    UC-->>WH: FuelRecordedResult
    WH->>TG: await sendMessage (Markdown + Inline Keyboard)
    WH-->>TG: HTTP 200 OK
    TG-->>Rider: Tampilkan hasil & pengingat servis
```

### 3. Spesifikasi Formal Parser `/bensin`

Format: `/bensin <odo> <liter> [full|partial|e] [harga]`

#### Aturan Normalisasi & Disambiguasi
1. **Tokenisasi:** Pisahkan argumen berdasarkan spasi beruntun (`\s+`). Abaikan `@BotUsername` jika menempel pada `/bensin@JejakOdoBot`.
2. **Tanpa Argumen (0 token):** Masuk ke *Conversational Flow* `BENSIN`.
3. **Argumen 1 (`odo`):** Hapus pemisah ribuan titik/koma (contoh `25.400` → `25400`). Wajib bilangan bulat $\ge 0$.
4. **Argumen 2 (`liter`):** Ganti koma `,` menjadi titik `.` (contoh `4,2` → `4.2`). Wajib float $> 0$.
5. **Argumen 3 & 4 (Opsional & Fleksibel):**
   * Jika token ke-3 cocok dengan kata kunci status (`full`, `f`, `penuh`, `partial`, `p`, `ecer`, `parsial`, `e`, `reserve`), maka token ke-3 = **status** dan token ke-4 (jika ada) = **harga**.
   * Jika token ke-3 **tidak** cocok kata kunci status (misal langsung `55k` atau `55.000`) dan tidak ada token ke-4, maka status = **default `full`** dan token ke-3 = **harga**.
   * Parsing `[harga]`: Ubah ke huruf kecil; jika diakhiri `k` atau `rb`, kalikan `1000` (contoh `55k` → `55000`, `25.5k` → `25500`); selain itu hapus titik/koma pemisah ribuan (`55.000` → `55000`). Wajib integer $\ge 0$.
6. **Input Tidak Valid:** Jika jumlah/format argumen salah (misal `/bensin 25400 abc`), jangan langsung gagal membisu—balas pesan contoh format singkat sekaligus tawarkan masuk mode tanya-jawab.

#### Tabel Uji Parser (`/bensin`)

| Input Mentah | Hasil Parsing | Status Valid |
| --- | --- | --- |
| `/bensin` | Masuk mode *Conversational Flow* | Valid (Interactive) |
| `/bensin 25400 4.2 full 55000` | `odo=25400`, `liters=4.20`, `isFull=true`, `reserve=false`, `cost=55000` | Valid |
| `/bensin 25.400 4,2 55k` | `odo=25400`, `liters=4.20`, `isFull=true` (default), `cost=55000` | Valid |
| `/bensin 25520 2,5 p 25.000` | `odo=25520`, `liters=2.50`, `isFull=false`, `cost=25000` | Valid |
| `/bensin 25600 3 e 30k` | `odo=25600`, `liters=3.00`, `isFull=false`, `reserve=true`, `cost=30000` | Valid |
| `/bensin 25400 4,2` | `odo=25400`, `liters=4.20`, `isFull=true` (default), `cost=null` | Valid |
| `/bensin 25400 0 full` | Error: `liters` harus lebih besar dari `0` | Invalid |
| `/bensin 25400 full 4.2` | Error format: tampilkan contoh `/bensin <odo> <liter> [full\|partial] [harga]` | Invalid |

### 4. Konvensi `callback_data` ($\le 64$ Byte)

Telegram membatasi panjang `callback_data` maksimal **64 byte**. Dengan UUIDv7 (`36` byte), seluruh pola berikut aman di bawah batas:

| Pola `callback_data` | Panjang Maks | Aksi Server & Validasi |
| --- | --- | --- |
| `fl:edit:<fuelLogId>` | 44 byte | Buka menu edit cepat field BBM (atau tautan edit di Web) |
| `fl:undo:<fuelLogId>` | 44 byte | Tampilkan konfirmasi hapus log BBM terakhir milik user |
| `fl:part:<fuelLogId>` | 44 byte | Ubah `is_full = false` lalu jalankan `FuelChainRecalculator` & edit pesan |
| `fl:miss:<fuelLogId>` | 44 byte | Tandai `missed_previous = true` (dipakai saat muncul *anomaly warning*) |
| `fl:conf:<pendingKey>` | ~44 byte | Konfirmasi simpan saat `liters > tank_capacity` (payload sementara disimpan di `telegram_sessions` dengan `flow_type = 'BENSIN'`, `step = 'CONFIRM_TANK_WARNING'`) |
| `mi:snz7:<itemId>` | 44 byte | Snooze komponen selama 7 hari (`snoozed_until = now + 7d`) |
| `veh:sel:<vehicleId>` | 44 byte | Set `users.default_vehicle_id = vehicleId` dari `/motor` |
| `oil:type:<baseType>` | 23 byte | Pilih base oil (`MINERAL`, `SEMI_SYNTHETIC`, `FULL_SYNTHETIC`, `CUSTOM`) di `/oli` |
| `undo:cf:f:<logId>` | 46 byte | Eksekusi penghapusan `fuel_log` setelah user menekan `[Ya, Hapus]` |
| `undo:cf:m:<logId>` | 46 byte | Eksekusi penghapusan + rollback `maintenance_log` |
| `undo:cancel` | 11 byte | Batalkan konfirmasi `/undo` atau `/unlink` |

> **Keamanan Callback:** Setiap handler `callback_query` wajib memverifikasi `vehicle.user_id === currentUser.id` sebelum mengeksekusi mutasi agar ID yang dimanipulasi tidak bisa mengakses data pengguna lain.

### 5. State Machine *Conversational Flow* (`telegram_sessions`)

Sesi disimpan dengan **TTL 15 menit** sejak interaksi terakhir. Perintah `/cancel` kapan saja langsung menghapus sesi dan mengirim konfirmasi pembatalan.

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> BENSIN_ODO : /bensin tanpa parameter
    BENSIN_ODO --> BENSIN_LITER : input odometer valid
    BENSIN_LITER --> BENSIN_STATUS : input liter valid
    BENSIN_STATUS --> BENSIN_COST : pilih Full / Partial / Reserve E
    BENSIN_COST --> IDLE : input biaya atau Skip simpan log

    IDLE --> OLI_TYPE : /oli
    OLI_TYPE --> OLI_ODO : pilih jenis base oil
    OLI_ODO --> OLI_BRAND : input odometer atau pakai odo saat ini
    OLI_BRAND --> OLI_COST : input merk/spec atau Skip
    OLI_COST --> IDLE : input biaya atau Skip simpan log oli

    IDLE --> SERVIS_ITEMS : /servis Phase 2
    SERVIS_ITEMS --> SERVIS_ODO : multi-select komponen selesai
    SERVIS_ODO --> SERVIS_COST : input odometer servis
    SERVIS_COST --> IDLE : input rincian/biaya simpan service_session

    IDLE --> UNDO_CONFIRM : /undo
    UNDO_CONFIRM --> IDLE : klik Ya Hapus atau Batal

    IDLE --> UNLINK_CONFIRM : /unlink
    UNLINK_CONFIRM --> IDLE : klik Ya Putus Tautan atau Batal

    BENSIN_ODO --> IDLE : /cancel atau TTL > 15m
    BENSIN_LITER --> IDLE : /cancel atau TTL > 15m
    BENSIN_STATUS --> IDLE : /cancel atau TTL > 15m
    BENSIN_COST --> IDLE : /cancel atau TTL > 15m
    OLI_TYPE --> IDLE : /cancel atau TTL > 15m
    OLI_ODO --> IDLE : /cancel atau TTL > 15m
    OLI_BRAND --> IDLE : /cancel atau TTL > 15m
    OLI_COST --> IDLE : /cancel atau TTL > 15m
    UNDO_CONFIRM --> IDLE : /cancel atau TTL > 15m
    UNLINK_CONFIRM --> IDLE : /cancel atau TTL > 15m
```

---

## Bagian B — Core Domain Algorithms (Pseudocode Deterministik)

### 1. `FuelChainRecalculator.recalculate(vehicleId, enableReserveStrategy)`

Dipanggil setiap kali ada insert (normal maupun *backdated*), update, atau delete pada `fuel_logs`. Berjalan di dalam `IUnitOfWork` dengan penguncian `lockVehicleId = vehicleId`. Pada MVP, `enableReserveStrategy = false` sehingga mode `e` tetap dicatat sebagai `VOID_CHAIN`/`ACCUMULATING` (dan mulai aktif sebagai `ESTIMATED` di Phase 2 dengan `enableReserveStrategy = true`).

```typescript
function recalculateFuelChain(vehicleId: string, enableReserveStrategy: boolean): void {
  const vehicle = vehicleRepo.findById(vehicleId);
  const logs = fuelRepo.findAllOrderedChronologically(vehicleId);
  // Urutan resmi: logged_at ASC, effective_odometer ASC, created_at ASC

  let lastFullAnchor: FuelLog | null = null;
  let pendingPartials: FuelLog[] = [];
  let lastReserveAnchor: FuelLog | null = null;       // Phase 2 (E-to-E)
  let reserveIntermediates: FuelLog[] = [];           // Phase 2 (E-to-E)

  for (const log of logs) {
    // 1. Tangani missed_previous terlebih dahulu (memutus semua rantai sebelumnya)
    if (log.missedPrevious) {
      markAllAsVoidChain(pendingPartials);
      markAllAsVoidChain(reserveIntermediates);
      pendingPartials = [];
      lastFullAnchor = null;
      lastReserveAnchor = null;
      reserveIntermediates = [];

      if (log.isFull) {
        updateLog(log.id, { status: 'BASELINE', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
        lastFullAnchor = log;
      } else if (enableReserveStrategy && log.isReserveMarker) {
        updateLog(log.id, { status: 'BASELINE', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
        lastReserveAnchor = log;
      } else {
        updateLog(log.id, { status: 'VOID_CHAIN', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
      }
      continue;
    }

    // 2. Pengisian FULL (prioritas utama: Full-to-Full atau Cumulative Partial)
    if (log.isFull) {
      // Reset rantai reserve jika user berpindah ke FULL
      markAllAsVoidChain(reserveIntermediates);
      lastReserveAnchor = null;
      reserveIntermediates = [];

      if (lastFullAnchor === null) {
        // Pengisian FULL pertama kali (baseline baru)
        markAllAsVoidChain(pendingPartials);
        pendingPartials = [];
        updateLog(log.id, { status: 'BASELINE', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
        lastFullAnchor = log;
        continue;
      }

      const distance = log.effectiveOdometer - lastFullAnchor.effectiveOdometer;
      const totalLiters = sumLiters(pendingPartials) + log.liters;

      if (distance <= 0 || totalLiters <= 0) {
        markAllAsVoidChain(pendingPartials);
        pendingPartials = [];
        updateLog(log.id, { status: 'BASELINE', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
        lastFullAnchor = log;
        continue;
      }

      const kmPerLiter = round2(distance / totalLiters);
      const costPerKm = computeCostPerKmIfComplete(pendingPartials.concat(log), distance);

      updateLog(log.id, { status: 'CALCULATED', kmPerLiter, costPerKm, resolvedByLogId: null });
      for (const p of pendingPartials) {
        updateLog(p.id, { status: 'ACCUMULATING', kmPerLiter: null, costPerKm: null, resolvedByLogId: log.id });
      }

      pendingPartials = [];
      lastFullAnchor = log;
      continue;
    }

    // 3. Pengisian PARTIAL (isFull == false)
    if (lastFullAnchor !== null) {
      // Ada baseline FULL aktif → masuk keranjang akumulasi Full-to-Full
      pendingPartials.push(log);
      updateLog(log.id, { status: 'ACCUMULATING', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
      continue;
    }

    // 4. Cold-Start Partial (belum ada FULL baseline) → cek Reserve-to-Reserve (Phase 2) atau VOID_CHAIN
    if (enableReserveStrategy && log.isReserveMarker) {
      if (lastReserveAnchor === null) {
        // Titik E1 pertama ditetapkan sebagai BASELINE segmen E-to-E
        updateLog(log.id, { status: 'BASELINE', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
        lastReserveAnchor = log;
        reserveIntermediates = [];
      } else {
        // Titik E2 → hitung estimasi memakai Liter_E1 + parsial di antara E1..E2 (TIDAK termasuk Liter_E2)
        const distance = log.effectiveOdometer - lastReserveAnchor.effectiveOdometer;
        const consumedLiters = lastReserveAnchor.liters + sumLiters(reserveIntermediates);
        const kmPerLiter = distance > 0 && consumedLiters > 0 ? round2(distance / consumedLiters) : null;
        const costPerKm = computeCostPerKmIfComplete([lastReserveAnchor, ...reserveIntermediates], distance);

        updateLog(log.id, {
          status: kmPerLiter !== null ? 'ESTIMATED' : 'BASELINE',
          kmPerLiter,
          costPerKm,
          resolvedByLogId: null,
        });
        for (const r of reserveIntermediates) {
          updateLog(r.id, { status: 'ACCUMULATING', kmPerLiter: null, costPerKm: null, resolvedByLogId: log.id });
        }
        lastReserveAnchor = log;
        reserveIntermediates = [];
      }
    } else if (enableReserveStrategy && lastReserveAnchor !== null) {
      reserveIntermediates.push(log);
      updateLog(log.id, { status: 'ACCUMULATING', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
    } else {
      updateLog(log.id, { status: 'VOID_CHAIN', kmPerLiter: null, costPerKm: null, resolvedByLogId: null });
    }
  }

  // 5. Sinkronisasi ulang current_odometer dari nilai maksimum seluruh sumber
  syncVehicleCurrentOdometer(vehicle);
}

function syncVehicleCurrentOdometer(vehicle: Vehicle): void {
  const maxFuelOdo = fuelRepo.getMaxEffectiveOdometer(vehicle.id) ?? 0;
  const maxMaintOdo = maintRepo.getMaxEffectiveOdometer(vehicle.id) ?? 0;
  const maxResetEffectiveOdo = odometerResetRepo.getMaxEffectiveOdometer(vehicle.id) ?? 0;
  // maxResetEffectiveOdo = SUM(offset_added sampai reset tersebut) + new_odometer terakhir
  const effectiveCurrentOdo = Math.max(
    vehicle.initialOdometer,
    maxFuelOdo,
    maxMaintOdo,
    maxResetEffectiveOdo,
  );
  const displayCurrentOdo = Math.max(0, effectiveCurrentOdo - vehicle.odometerOffset);
  vehicleRepo.updateCurrentOdometer(vehicle.id, displayCurrentOdo);
}
```

### 2. `MaintenanceEvaluator.evaluate(...)`

```typescript
const STATUS_RANK = {
  UNINITIALIZED: 0,
  OK: 1,
  WARNING: 2,
  DUE: 3,
  OVERDUE: 4,
} as const;

function evaluateMaintenanceItem(
  item: MaintenanceItem,
  effectiveCurrentOdo: number,
  todayDate: string, // YYYY-MM-DD sesuai timezone user
  nowUtc: Date,
  oilItemStatus?: HealthStatus,
): ReminderEvaluationResult {
  const isSnoozed = item.snoozedUntil !== null && nowUtc < new Date(item.snoozedUntil);

  if (!item.isActive || (item.lastServiceOdo === null && item.lastServiceDate === null)) {
    return { status: 'UNINITIALIZED', kmRemaining: null, daysRemaining: null, isSnoozed };
  }

  let worstStatus: HealthStatus = 'OK';
  let kmRemaining: number | null = null;
  let daysRemaining: number | null = null;

  // A. Evaluasi Jarak (KM)
  if (item.intervalKm !== null && item.nextDueOdo !== null) {
    kmRemaining = item.nextDueOdo - effectiveCurrentOdo;
    const graceKm = Math.min(100, Math.floor(item.intervalKm * 0.1));
    const defaultWarnKm = item.category === 'OIL'
      ? Math.max(Math.round(item.intervalKm * 0.15), 250)
      : Math.round(item.intervalKm * 0.15);
    const warningKm = item.warningKmOverride ?? defaultWarnKm;

    let distStatus: HealthStatus = 'OK';
    if (kmRemaining < -graceKm) distStatus = 'OVERDUE';
    else if (kmRemaining <= 0) distStatus = 'DUE';
    else if (kmRemaining <= warningKm) distStatus = 'WARNING';

    worstStatus = maxStatus(worstStatus, distStatus);
  }

  // B. Evaluasi Waktu (Hari)
  if (item.intervalMonths !== null && item.nextDueDate !== null) {
    daysRemaining = diffDays(todayDate, item.nextDueDate); // positif jika belum jatuh tempo
    const warningDays = item.warningDaysOverride ?? 14;

    let timeStatus: HealthStatus = 'OK';
    if (daysRemaining < -3) timeStatus = 'OVERDUE';
    else if (daysRemaining <= 0) timeStatus = 'DUE';
    else if (daysRemaining <= warningDays) timeStatus = 'WARNING';

    worstStatus = maxStatus(worstStatus, timeStatus);
  }

  // C. Evaluasi Siklus Ganti Oli (khusus Filter Oli / interval_oil_cycles)
  if (item.intervalOilCycles !== null) {
    let cycleStatus: HealthStatus = 'OK';
    if (item.oilCyclesSinceLast > item.intervalOilCycles) {
      cycleStatus = 'OVERDUE';
    } else if (item.oilCyclesSinceLast === item.intervalOilCycles) {
      cycleStatus = 'DUE';
    } else if (
      item.oilCyclesSinceLast === item.intervalOilCycles - 1 &&
      oilItemStatus !== undefined &&
      STATUS_RANK[oilItemStatus] >= STATUS_RANK.WARNING
    ) {
      cycleStatus = 'WARNING';
    }
    worstStatus = maxStatus(worstStatus, cycleStatus);
  }

  return { status: worstStatus, kmRemaining, daysRemaining, isSnoozed };
}
```

### 3. `OdometerResetService` & `MaintenanceRollbackService`

* **Odometer Reset (`recordOdometerReset`):**
  1. Validasi `previousOdometer >= vehicle.currentOdometer` dan `newOdometer >= 0`.
  2. Hitung `offsetAdded = previousOdometer - newOdometer` (wajib $\ge 0$; bila spidometer baru disetel persis ke angka lama maka `offsetAdded = 0`).
  3. Simpan baris baru di `odometer_resets`, lalu perbarui atomik `vehicles.odometer_offset += offsetAdded` dan `vehicles.current_odometer = newOdometer`.
  4. Untuk log baru sesudah reset, `effective_odometer = odometer + vehicle.odometer_offset`. Khusus *backdated log* yang `logged_at` / `serviced_at`-nya sebelum `reset_at`, `effective_odometer` dihitung memakai akumulasi `offset_added` dari seluruh `odometer_resets` dengan `reset_at <= logTimestamp`.

* **Maintenance Rollback (`deleteOrEditMaintenanceLog`):**
  1. Hapus atau perbarui log target di `maintenance_logs`.
  2. Ambil log servis terbaru yang masih tersisa untuk `maintenance_item_id` terkait (`ORDER BY serviced_at DESC, effective_odometer DESC LIMIT 1`).
  3. Jika masih ada log tersisa (`prevLog`): set `last_service_odo = prevLog.effectiveOdometer`, `last_service_date = date(prevLog.servicedAt)`, `current_oil_base_type = prevLog.oilBaseType` (khusus `OIL`), hitung ulang `next_due_odo` & `next_due_date`, serta reset `last_notified_status = null`.
  4. Jika tidak ada log tersisa: kembalikan ke `UNINITIALIZED` (`last_service_odo = null`, `last_service_date = null`, `next_due_odo = null`, `next_due_date = null`, dan `current_oil_base_type = null`).
  5. Jika log yang dimutasi atau item terkait berhubungan dengan oli mesin (`category = 'OIL'`) atau `interval_oil_cycles`: hitung ulang `oil_cycles_since_last` secara deterministik sebagai jumlah log servis `OIL` yang memiliki `(serviced_at > item.last_service_date)` (atau seluruh log `OIL` bila item masih `UNINITIALIZED`).
  6. Jalankan `syncVehicleCurrentOdometer(vehicle)` agar `current_odometer` turun kembali bila log yang dihapus merupakan rekor odometer tertinggi.

### 4. `ProactiveReminderJob` (Phase 2 — HTTP Cron Tiap Jam)

1. Dipicu tiap jam pada menit `:00` melalui endpoint `GET/POST /api/cron/reminders` (diamankan `Authorization: Bearer <CRON_SECRET>`) oleh external cron gratis di **Vercel Hobby** (`cron-job.org` / GitHub Actions / QStash) atau **Vercel Cron Jobs** (`vercel.json`) pada paket Pro.
2. Cari semua user yang memiliki `telegram_chat_id IS NOT NULL` di mana jam lokal saat ini pada `user.timezone` sama dengan `user.reminder_hour`.
3. Untuk setiap motor aktif user:
   * Evaluasi semua `maintenance_items` yang `is_active = true` dan **tidak sedang di-snooze** (`snoozed_until IS NULL OR now >= snoozed_until`).
   * Filter item yang layak dikirim ke `AlertDispatcher`:
     * **Eskalasi Status:** `STATUS_RANK[currentStatus] > STATUS_RANK[item.lastNotifiedStatus ?? 'OK']` (misal `OK → WARNING`, `WARNING → DUE`, `DUE → OVERDUE`), **ATAU**
     * **Pengingat Ulang Mingguan:** `currentStatus === 'OVERDUE'` AND `daysSince(item.lastNotifiedAt) >= 7`.
4. Gabungkan seluruh item lolos filter milik satu motor ke **satu pesan ringkasan** per motor (mencegah spam pesan terpisah per komponen).
5. Setelah pengiriman sukses via `TelegramNotifier` (wajib di-`await` sebelum response HTTP cron dikembalikan), simpan ke `notification_logs` dan perbarui `last_notified_status` serta `last_notified_at`.

---

## 5. Matriks Unit Test Prioritas (Mapping ke Acceptance Criteria MVP)

| ID | Skenario Uji | Komponen Target | Hasil yang Diharapkan |
| --- | --- | --- | --- |
| `UT-01` | Full-to-Full normal (`20000` → `20200`, `4.0 L`) | `FuelChainRecalculator` | Log 1 `BASELINE`, Log 2 `CALCULATED` (`50.00 km/L`) |
| `UT-02` | Cumulative Partial (`20000 FULL`, `2.5 P`, `2.0 P`, `4.5 FULL 20420`) | `FuelChainRecalculator` | 2 log parsial `ACCUMULATING` + `resolvedByLogId`, log akhir `46.67 km/L` |
| `UT-03` | Cold-Start Partial sebelum ada `BASELINE` `FULL` | `FuelChainRecalculator` | Log parsial awal berstatus `VOID_CHAIN`, log `FULL` pertama menjadi `BASELINE` |
| `UT-04` | `missed_previous = true` di tengah rantai `ACCUMULATING` | `FuelChainRecalculator` | Semua pending parsial jadi `VOID_CHAIN`, log `FULL` baru jadi `BASELINE` |
| `UT-05` | Sisip log *backdated* + edit/delete log tengah + tie-breaker timestamp sama | `FuelChainRecalculator` | Rantai terhitung ulang kronologis & `current_odometer` sinkron |
| `UT-06` | `effective_current_odo` setelah ganti spidometer (`offset = 42000`) | `MaintenanceEvaluator` | `kmRemaining` tetap positif/akurat memakai `current_odometer + odometer_offset` |
| `UT-07` | Evaluasi 5 status (`grace_km = min(100, 10%)`, `days_remaining <= -3`, `oil_cycles`) | `MaintenanceEvaluator` | Status selalu *mutually exclusive*, termasuk Filter Oli ikut `WARNING` sebelum siklus ke-2 |
| `UT-08` | Snooze aktif menyembunyikan item dari reactive & cron | `EvaluateRemindersUseCase` | Item tidak masuk daftar alert selama `now < snoozed_until` |
| `UT-09` | Parsing `/bensin 25.400 4,2 55k` vs `/bensin 25400 2,5 p 25000` | `TelegramCommandParser` | Format angka ID/desimal koma/shorthand `k` terurai akurat |
| `UT-10` | Duplikasi webhook `update_id` yang sama | Webhook Handler | Hanya diproses sekali, request kedua langsung `200 OK` |
