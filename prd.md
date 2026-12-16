# Product Requirements Document (PRD): JejakOdo

**Personal Motorcycle Fuel & Maintenance Tracker (Web + Telegram Bot)**

| Metadata | Keterangan |
| --- | --- |
| **Versi Dokumen** | `1.3` |
| **Status** | `Ready for Technical Design` |
| **Model Deployment** | Personal Cloud / Serverless (MVP), Multi-User Ready (SaaS-capable) |
| **Lokalisasi Default** | Mata uang `IDR`, Jarak `KM`, Volume `Liter`, Timezone `Asia/Jakarta` (configurable per user) |
| **Pendekatan Teknis** | Tech-Agnostic (Modular Monolith + Clean Architecture + SOLID) |

---

## 1. Product Overview, Objectives, Scope & Success Metrics

### 1.1. Ringkasan Produk

**JejakOdo** adalah sistem pencatatan dan pemantauan kesehatan sepeda motor berbasis **Web** dan **Telegram Bot**. Fokus utamanya adalah mempermudah input data harian (terutama saat berada di SPBU atau bengkel lewat Telegram dalam hitungan detik) sekaligus menyajikan analitik konsumsi BBM, jadwal ganti oli, pengeluaran, dan umur suku cadang secara terpusat di Web Dashboard.

### 1.2. Tujuan Utama

* Menghitung konsumsi BBM ($\text{km/L}$) dan biaya per kilometer ($\text{Rp/km}$) secara akurat untuk pengisian *Full-to-Full* maupun pengisian parsial (*non-full*).
* Mengotomatisasi pelacakan jadwal ganti oli dan suku cadang berdasarkan **jarak tempuh (KM)**, **waktu (Bulan)**, atau **siklus ganti oli**—mana yang lebih dulu tercapai.
* Memberikan pengingat proaktif sebelum dan sesudah batas servis terlewati setiap kali odometer diperbarui maupun melalui jadwal harian.
* Dibangun dengan arsitektur berbasis **SOLID Principles** agar *core domain logic* terisolasi dan dapat dipakai bersama oleh Web, Telegram Bot, serta ekspansi platform di masa depan (misalnya WhatsApp atau Mobile App).

### 1.3. Target Pengguna & Model Deployment

* **Phase 1 (MVP):** Ditujukan untuk penggunaan personal / cloud pribadi (individu atau keluarga). Instance menyediakan flag konfigurasi `REGISTRATION_ENABLED` (bisa ditutup/invite-only setelah akun pemilik dibuat).
* **Kesiapan Multi-User Publik:** Seluruh entitas data wajib terisolasi per `user_id`, menggunakan timezone per pengguna, serta memisahkan otorisasi akses di lapisan Application Service sehingga siap dikembangkan menjadi layanan multi-user publik tanpa merombak inti sistem.

### 1.4. Scope (In-Scope vs Out-of-Scope v1/MVP)

**In-Scope (MVP / Phase 1):**
* Registrasi & autentikasi berbasis Web, serta penautan akun Web ↔ Telegram via *deep-link* atau kode OTP.
* Manajemen profil **multi-vehicle** sejak MVP di Web maupun Telegram (`/motor`), dengan satu motor aktif default.
* Pencatatan BBM metode *Full-to-Full* dan *Cumulative Partial*, termasuk penanganan *missed fill-up* dan *backdated input*.
* Pelacakan **Oli Mesin** (*Dual-Trigger* KM/Bulan) dengan auto-sync dari input BBM dan pengingat reaktif.
* Telegram Bot *quick command* (`/bensin`, `/oli`, `/status`, `/motor`, `/undo`) beserta *conversational fallback*.
* Web Dashboard ringkas + riwayat log BBM & oli dengan fitur edit/hapus (*auto-recalculation*).

**Out-of-Scope (v1/MVP — Masuk Phase Selanjutnya atau Tidak Termasuk):**
* Kalkulasi efisiensi motor listrik (`ELECTRIC`, $\text{Wh/km}$) — tipe `ELECTRIC` berstatus *reserved* di enum pada MVP dan belum mengaktifkan kalkulator efisiensi daya.
* Pelacakan suku cadang lengkap + custom parts, *Reserve-to-Reserve (E-to-E)*, dan *Scheduled Cron Reminders* (Phase 2).
* OCR foto struk SPBU/spidometer dan ekspor PDF/CSV (Phase 3).
* Integrasi perangkat keras OBD-II, GPS tracker real-time, maupun sistem billing/pembayaran SaaS.

### 1.5. Success Metrics (KPIs)

| Metrik | Target | Cara Mengukur |
| --- | --- | --- |
| **Kecepatan Input di SPBU** | $\le 10$ detik | Waktu dari mengetik `/bensin ...` hingga menerima pesan konfirmasi Telegram |
| **Akurasi & Konsistensi Rekalkulasi** | $100\%$ | Tidak ada nilai $\text{km/L}$ atau `current_odometer` yang menyimpang setelah edit/hapus/backdated input |
| **Performa Respon Webhook** | $P_{95} < 1{,}5$ detik | Latensi pemrosesan webhook Telegram hingga balasan dikirim |
| **Ketepatan Pengingat** | $0$ alarm spam | Tidak ada notifikasi duplikat beruntun untuk status komponen yang sama dalam 1 hari |

---

## 2. Authentication, Account Linking & Vehicle Onboarding

### 2.1. Registrasi & Autentikasi Web

Pengguna **wajib mendaftar dan masuk melalui Web App terlebih dahulu** sebelum menggunakan Telegram Bot.

* **Registrasi Akun:** Email (unik, case-insensitive) dan password. Pada mode personal/tertutup, administrator dapat menonaktifkan pendaftaran publik melalui konfigurasi `REGISTRATION_ENABLED=false`.
* **Pengaturan Profil Pengguna:**
  * `timezone` (default: `Asia/Jakarta`) — digunakan sebagai acuan jam pengiriman pengingat terjadwal dan tampilan tanggal.
  * `currency` (default: `IDR`) dan `distance_unit` (default: `KM`).
  * `default_vehicle_id` — motor aktif default untuk input cepat di Telegram maupun Web.
  * `reminder_hour` (default: `8` / pukul 08:00 waktu lokal pengguna).

### 2.2. Alur Penautan Akun Web ↔ Telegram

Karena autentikasi utama berada di Web, akun Telegram dihubungkan menggunakan mekanisme token sekali pakai (*single-use*).

1. Pengguna membuka menu **Settings → Telegram Linking** di Web App dan menekan tombol **Hubungkan Telegram**.
2. Sistem membuat token acak yang aman secara kriptografis (misal 32 karakter hex untuk *deep-link* dan kode pendek 6–8 karakter alfanumerik untuk input manual), menyimpannya dalam bentuk hash di `telegram_link_tokens` dengan masa berlaku (**TTL**) **10 menit**.
3. Web menampilkan dua opsi penautan:
   * **Jalur Deep-Link (Utama):** Tombol/tautan `https://t.me/<BotUsername>?start=<token>` yang langsung mengirim `/start <token>` saat dibuka di Telegram.
   * **Jalur Manual (OTP/Kode):** Pengguna mengirim `/link <kode>` ke bot.
4. Bot memvalidasi token (belum kedaluwarsa, belum digunakan), mengikat `telegram_chat_id` ke `user_id` terkait, dan menandai token sebagai terpakai.
5. **Aturan Relasi & Keamanan:**
   * Relasi `user_id` ↔ `telegram_chat_id` bersifat **1-to-1**. Satu akun Telegram hanya dapat tertaut ke satu akun JejakOdo.
   * Jika chat Telegram yang belum tertaut mengirim perintah selain `/start`, `/link`, atau `/help`, bot membalas instruksi singkat untuk login ke Web dan melakukan tautan akun.
   * Pengguna dapat memutuskan tautan kapan saja lewat Web (**Unlink Telegram**) atau lewat command `/unlink` di bot (dengan konfirmasi).

### 2.3. Onboarding & Profil Motor (Multi-Vehicle Sejak MVP)

Setelah registrasi Web, pengguna diarahkan ke *Onboarding Wizard* untuk mendaftarkan minimal satu sepeda motor. Pengguna dapat menambah lebih dari satu motor (*multi-vehicle*) sejak Phase 1 (MVP). Motor pertama otomatis ditetapkan sebagai `default_vehicle_id` (motor aktif).

* **Aturan Fallback Motor Aktif:** Jika motor yang sedang menjadi `default_vehicle_id` diarsipkan atau dihapus, sistem otomatis memindahkan `default_vehicle_id` ke motor aktif lain yang tersisa (atau menjadi `null` jika tidak ada motor aktif tersisa).

| Field | Tipe Data | Wajib | Keterangan |
| --- | --- | --- | --- |
| **Nama / Alias Motor** | String (max 60) | Ya | Contoh: `"Vixion Harian"`, `"Vario Istri"` |
| **Kategori / Jenis Motor** | Enum | Ya | `MATIC`, `BEBEK`, `SPORT_MANUAL`, `ELECTRIC` (*reserved*) |
| **Merk (`brand`)** | String (max 40) | Ya | Contoh: `"Yamaha"`, `"Honda"` |
| **Model (`model`)** | String (max 60) | Ya | Contoh: `"Vixion R"`, `"Vario 160"` |
| **Tahun (`year`)** | Int (1970–tahun kini+1) | Ya | Contoh: `2018` |
| **Plat Nomor (`plate_number`)** | String (max 15) | Tidak | Opsional, berguna untuk membedakan motor sejenis atau pengingat pajak |
| **Tipe Pendingin (`cooling_type`)** | Enum | Ya | `AIR_COOLED`, `LIQUID_COOLED` (menentukan tracking *coolant*) |
| **Kapasitas Tangki (`tank_capacity`)** | Float (Liter) | Ya | Harus $> 0$. Dipakai sebagai batas *soft warning* input BBM |
| **Odometer Awal (`initial_odometer`)** | Int (KM) | Ya | Titik acuan (*baseline*) saat motor didaftarkan ($\ge 0$). Menjadi nilai awal `current_odometer` |

> **Auto-Seeding & Baseline Motor Terpakai:**
> 1. Berdasarkan `type` dan `cooling_type`, sistem otomatis membuat daftar komponen awal di `maintenance_items`. Contoh: `SPORT_MANUAL` / `BEBEK` mengaktifkan *Rantai & Gear Set* serta *Pelumasan Rantai*; `MATIC` mengaktifkan *V-Belt & Roller* serta *Oli Gardan*; `LIQUID_COOLED` mengaktifkan *Air Radiator (Coolant)*.
> 2. Untuk mencegah alarm palsu pada motor bekas/yang sudah berjalan (misal odometer awal `20.000 km`), seluruh komponen hasil *auto-seed* berstatus awal **`UNINITIALIZED`** (`last_service_odo = null`, `last_service_date = null`).
> 3. Pada langkah terakhir onboarding, pengguna diberi opsi (*opsional, bisa dilewati*) untuk langsung mengisi **kapan terakhir kali ganti oli mesin** (odometer & tanggal + jenis oli) agar pelacakan oli langsung aktif sejak hari pertama.

---

## 3. Functional Requirements & Business Rules

### 3.1. Fuel Tracking & Consumption Engine

Setiap pencatatan BBM memiliki field berikut:

| Field | Wajib | Keterangan |
| --- | --- | --- |
| `odometer` | Ya | Angka spidometer saat isi BBM (Int KM) |
| `liters` | Kondisional | Jumlah liter. Wajib diisi **kecuali** `total_cost` dan `price_per_liter` keduanya diisi (sistem menghitung `liters = round(total_cost / price_per_liter, 2)`) |
| `total_cost` | Tidak | Total bayar dalam IDR (Int) |
| `price_per_liter` | Tidak | Harga BBM per liter dalam IDR (Int). Jika `liters` dan `total_cost` diisi tanpa `price_per_liter`, sistem dapat menurunkan nilai estimasinya untuk analitik |
| `fuel_type` | Tidak | Contoh: `Pertalite`, `Pertamax`, `Shell Super` |
| `is_full` | Ya | Boolean (`true` = isi penuh hingga batas leher tangki/auto-stop) |
| `is_reserve_marker` | Tidak | Boolean (default `false`), penanda pengisian dilakukan saat indikator BBM kedip/`E` (untuk Metode 3) |
| `missed_previous` | Tidak | Boolean (default `false`), penanda bahwa pengguna sempat isi bensin sebelumnya namun lupa mencatat |
| `logged_at` | Ya | Timestamp kejadian pengisian (default waktu saat input, bisa diubah untuk *backdated entry*) |
| `notes` | Tidak | Catatan singkat opsional (misal nama SPBU) |

#### A. Metode 1: Full-to-Full (`AKTUAL` — Primary)

Berlaku jika log sebelumnya yang mengakhiri segmen berstatus `FULL` (atau `BASELINE` full) dan log saat ini juga berstatus `FULL` (serta `missed_previous = false`):

$$\text{Konsumsi (km/L)} = \frac{\text{Odo}_{\text{sekarang}} - \text{Odo}_{\text{full\_sebelumnya}}}{\text{Liter}_{\text{sekarang}}}$$

* Hasil ditandai dengan `calculation_status = CALCULATED` dan label **`AKTUAL`**.
* Pengisian `FULL` pertama kali untuk sebuah motor (atau `FULL` pertama setelah `missed_previous = true`) ditetapkan sebagai **`BASELINE`** (`km_per_liter = null`).

#### B. Metode 2: Cumulative Partial / Akumulasi Parsial (`AKTUAL`)

Karena sisa BBM di tangki tidak diketahui pasti saat pengisian parsial, sistem menerapkan **Cumulative Full-to-Full**:

1. Saat pengguna menginput dengan `is_full = false` (`PARTIAL`), sistem tidak memaksakan angka $\text{km/L}$ palsu. Status log ditandai sebagai `ACCUMULATING`.
2. **Cold-Start Partial Fill-up:** Jika pengisian pertama kali untuk sebuah motor langsung bertipe `PARTIAL` (sebelum pernah ada pengisian `FULL` `BASELINE`), sistem **tidak** mengakumulasi liter tersebut terhadap `initial_odometer` karena sisa bensin awal di tangki tidak diketahui. Log parsial sebelum `BASELINE` pertama diberi status `VOID_CHAIN` (volume & biayanya tetap dihitung di analitik pengeluaran), dan pengisian `FULL` pertama kali akan ditetapkan sebagai `BASELINE`.
3. Saat pengguna akhirnya melakukan pengisian `is_full = true` berikutnya (tanpa terputus oleh `missed_previous`), sistem menjumlahkan seluruh liter parsial yang tertunda dengan liter pengisian full terakhir, lalu menghitung rata-rata aktual sepanjang rentang tersebut:

$$\text{Konsumsi Rata-rata (km/L)} = \frac{\text{Odo}_{\text{full\_sekarang}} - \text{Odo}_{\text{full\_terakhir}}}{\left(\sum \text{Liter}_{\text{parsial}}\right) + \text{Liter}_{\text{full\_sekarang}}}$$

* Seluruh log parsial pada rentang tersebut tetap tercatat liter & biayanya, sedangkan nilai $\text{km/L}$ gabungan disimpan pada log penutup (`FULL`) dengan status `CALCULATED` (dan log parsial terkait dapat ditautkan ke `resolved_by_log_id` atau ditandai telah selesai diakumulasi).

**Simulasi Perhitungan:**

| Tanggal | Odometer | Liter | Status | Perhitungan Sistem |
| --- | --- | --- | --- | --- |
| 1 Des | 20.000 km | 6,00 L | `FULL` | *`BASELINE` ditetapkan (Titik awal)* |
| 5 Des | 20.150 km | 2,50 L | `PARTIAL` | *`ACCUMULATING`* (Akumulasi liter = 2,50 L) |
| 8 Des | 20.280 km | 2,00 L | `PARTIAL` | *`ACCUMULATING`* (Akumulasi liter = 4,50 L) |
| 12 Des | 20.420 km | 4,50 L | `FULL` | $\frac{20.420 - 20.000}{2{,}50 + 2{,}00 + 4{,}50} = \frac{420}{9{,}00} = \mathbf{46{,}67\text{ km/L}}$ |

#### C. Metode 3: Reserve-to-Reserve / Indikator E-to-E (`ESTIMASI` — Phase 2)

Ditujukan bagi pengguna yang tidak pernah mengisi tangki hingga penuh dan selalu mengisi saat indikator BBM berkedip/`E`:

1. Pengguna menandai opsi `is_reserve_marker = true` (*"Isi saat indikator kedip/E"*).
2. Jika pengisian sebelumnya bertanda `E` ($E_1$) dengan volume $\text{Liter}_{E_1}$ dan sekarang mencapai titik `E` lagi ($E_2$), maka bensin yang habis terpakai sejak $E_1$ hingga $E_2$ adalah bensin yang diisi di $E_1$ ditambah seluruh pengisian parsial (jika ada) di antara $E_1$ dan $E_2$:

$$\text{Konsumsi Estimasi (km/L)} = \frac{\text{Odo}_{E_2} - \text{Odo}_{E_1}}{\text{Liter}_{E_1} + \sum \text{Liter}_{\text{parsial\_di\_antara}}}$$

* Catatan penting: $\text{Liter}_{E_2}$ **tidak** masuk dalam penyebut rumus di atas, karena bensin yang baru diisi di $E_2$ baru akan dipakai untuk segmen setelah $E_2$.
* Hasil metode ini disimpan dengan `calculation_status = ESTIMATED` dan wajib diberi label **`ESTIMASI`** di UI agar tidak tercampur dengan metrik **`AKTUAL`** (*Full-to-Full*).
* Jika pengguna mencampur mode `FULL` dan `E`, metode `FULL` selalu menjadi prioritas utama.

#### D. Penanganan Lupa Catat (*Missed Fill-up*)

Jika pengguna sempat mengisi bensin di luar pencatatan dan mengaktifkan flag `missed_previous = true`:

1. Rantai perhitungan sebelum log ini **diputus** agar tidak menghasilkan angka `km/L` yang melambung semu.
2. Semua log `PARTIAL` (`ACCUMULATING`) yang belum terselesaikan sebelum titik ini diubah statusnya menjadi **`VOID_CHAIN`** (biaya dan liternya tetap dihitung dalam total pengeluaran bulanan, namun tidak ikut kalkulasi efisiensi).
3. Jika log saat ini bertipe `FULL`, statusnya menjadi **`BASELINE`** baru (`km_per_liter = null`). Jika bertipe `PARTIAL`, log tetap tidak memulai rantai `FULL` sampai pengisian `FULL` berikutnya dilakukan.

#### E. Kalkulasi Biaya per KM, Pembulatan & Validasi Input

* **Biaya per KM (`cost_per_km`):**
  * Dihitung pada log `CALCULATED` jika seluruh log pembentuk rentang tersebut memiliki `total_cost`:
  $$\text{Biaya/km} = \frac{\text{Total Biaya dalam Rentang}}{\text{Odo}_{\text{sekarang}} - \text{Odo}_{\text{awal\_rentang}}}$$
  * Jika sebagian log dalam rentang akumulasi tidak memiliki biaya, `cost_per_km` tidak ditampilkan untuk rentang tersebut (atau ditandai tidak lengkap), sedangkan total pengeluaran bulanan tetap menjumlahkan seluruh `total_cost` yang terisi.
* **Aturan Pembulatan:** `liters` disimpan/ditampilkan hingga 2 desimal (`4,20 L`), `km_per_liter` hingga 2 desimal (`46,67 km/L`), dan nominal biaya dalam bilangan bulat IDR (`Rp282/km`).
* **Validasi & Deteksi Anomali:**
  * Tolak input jika `liters <= 0` atau `odometer < 0`.
  * **Soft Warning Kapasitas Tangki:** Jika `liters > tank_capacity`, tampilkan peringatan konfirmasi (mencegah typo `45` liter padahal `4.5` liter), tetap bisa disimpan jika pengguna mengonfirmasi.
  * **Soft Warning Anomali Konsumsi:** Jika hasil kalkulasi berada di luar batas wajar motor (default `< 8 km/L` atau `> 100 km/L`, dapat diatur), tampilkan peringatan kemungkinan typo odometer/liter atau lupa mencatat pengisian sebelumnya (sediakan tombol cepat *"Tandai Lupa Catat Sebelumnya"*).

---

### 3.2. Oil Change Tracking

Sistem melacak penggantian oli mesin berdasarkan **Dual-Trigger (KM atau Waktu, mana yang lebih dulu tercapai)**.

**Data yang dicatat saat ganti oli:**
* Odometer saat ganti, Tanggal ganti (`serviced_at`), Merk & Viskositas oli (contoh: `Yamalube Super Sport 10W-40`), Total Biaya (opsional), dan **Jenis Base Oil**.

**Preset Interval Default Berdasarkan Jenis Oli (Dapat dikustomisasi per motor):**

| Jenis Base Oil | Default Sistem (KM) | Rentang Referensi (KM) | Default Sistem (Bulan) | Rentang Referensi (Bulan) |
| --- | --- | --- | --- | --- |
| **Mineral** | `1.500 km` | 1.500 – 2.000 km | `2 bulan` | 2 bulan |
| **Semi-Synthetic** | `2.500 km` | 2.000 – 2.500 km | `3 bulan` | 3 bulan |
| **Full Synthetic** | `3.500 km` | 3.000 – 4.000 km | `5 bulan` | 4 – 6 bulan |
| **Custom** | Input manual | Bebas | Input manual | Bebas |

**Aturan Perubahan Jenis Oli & Sinkronisasi Otomatis:**
* Saat pengguna mencatat ganti oli dengan jenis base oil berbeda (misal naik dari *Mineral* ke *Full Synthetic*), sistem menawarkan pembaruan `interval_km` dan `interval_months` mengikuti preset baru (kecuali pengguna memakai interval custom yang dikunci).
* Setiap kali `current_odometer` motor diperbarui (dari input BBM maupun servis lain), sistem langsung menghitung menggunakan odometer efektif (`effective_current_odo = current_odometer + odometer_offset`, identik dengan `current_odometer` selama belum pernah ganti spidometer):
  * `km_traveled = effective_current_odo - last_service_odo`
  * `km_remaining = next_due_odo - effective_current_odo` (dengan `next_due_odo = last_service_odo + interval_km`)
  * `days_remaining = next_due_date - today` (dengan `next_due_date = last_service_date + interval_months`)

---

### 3.3. Spare Parts & Maintenance Tracking

Selain oli mesin, sistem mendukung pelacakan komponen lain dengan dua jenis tindakan: **`REPLACE` (Ganti)** dan **`SERVICE` (Rawat / Bersihkan / Lumasi / Cek)**. Setiap item dapat memiliki `interval_km`, `interval_months`, atau keduanya (atau `interval_oil_cycles` khusus Filter Oli).

**Daftar Auto-Seed Komponen & Nilai Default Eksak:**

| Kriteria Motor | Komponen | Kategori | Tipe Aksi | Default KM | Default Waktu | Aturan Khusus |
| --- | --- | --- | --- | --- | --- | --- |
| **Semua** | Oli Mesin | `OIL` | `REPLACE` | `2.500 km` | `3 bulan` | Mengikuti preset jenis oli yang dipilih |
| **Semua** | Kampas Rem Depan | `PART` | `REPLACE` | `12.000 km` | — | Dapat ditambah interval bulan opsional |
| **Semua** | Kampas Rem Belakang | `PART` | `REPLACE` | `12.000 km` | — | — |
| **Semua** | Ban Depan | `PART` | `REPLACE` | `18.000 km` | `36 bulan` | — |
| **Semua** | Ban Belakang | `PART` | `REPLACE` | `15.000 km` | `36 bulan` | — |
| **Semua** | Busi | `PART` | `REPLACE` | `10.000 km` | `12 bulan` | — |
| **Semua** | Filter Udara | `PART` | `REPLACE` / `SERVICE` | `12.000 km` | `12 bulan` | Bisa diubah ke `SERVICE` tiap `4.000 km` untuk tipe washable |
| **Semua** | Filter Oli | `PART` | `REPLACE` | `5.000 km` | — | Mendukung trigger `interval_oil_cycles = 2` (tiap 2x ganti oli, mana lebih dulu) |
| **Semua** | Minyak Rem | `PART` | `REPLACE` | `20.000 km` | `24 bulan` | — |
| **Semua** | Aki (Battery) | `PART` | `REPLACE` | — | `24 bulan` | Berbasis waktu (opsional tambah KM) |
| **Liquid Cooled** | Air Radiator (Coolant) | `PART` | `REPLACE` | `12.000 km` | `12 bulan` | Hanya di-seed jika `cooling_type = LIQUID_COOLED` |
| **Sport / Bebek** | Pelumasan Rantai | `GENERAL` | `SERVICE` | `500 km` | `1 bulan` | Hanya di-seed jika `type` ∈ `{SPORT_MANUAL, BEBEK}` |
| **Sport / Bebek** | Rantai & Gear Set | `PART` | `REPLACE` | `18.000 km` | — | Hanya di-seed jika `type` ∈ `{SPORT_MANUAL, BEBEK}` |
| **Matic** | Oli Gardan | `PART` | `REPLACE` | `6.000 km` | `6 bulan` | Hanya di-seed jika `type = MATIC` |
| **Matic** | V-Belt & Roller | `PART` | `REPLACE` | `24.000 km` | `24 bulan` | Hanya di-seed jika `type = MATIC` |

**Fitur Tambahan Perawatan:**
* **Custom Component:** Pengguna dapat menambahkan komponen kustom (misalnya: *Servis CVT*, *Bearing Roda*, *Servis Sokbreker*, atau pengingat administratif berbasis waktu saja seperti *Pajak STNK Tahunan*).
* **Multi-Item Service Session:** Saat mengunjungi bengkel dan melakukan beberapa tindakan sekaligus dalam satu nota (misal Ganti Oli + Filter Oli + Busi + Jasa Bengkel), sistem mengelompokkannya ke dalam satu `service_sessions` sehingga pengguna dapat mencatat rincian per item sekaligus biaya jasa/total nota tanpa pencatatan ganda.

---

### 3.4. Smart Reminder & Alerting System

#### A. Definisi 5 Status Kesehatan Komponen (Mutually Exclusive)

Untuk mencegah tumpang tindih, status kesehatan setiap komponen dievaluasi dengan urutan prioritas terburuk berikut (jika punya target KM dan Waktu, ambil status yang paling kritis):

1. **`UNINITIALIZED`:** `last_service_odo` dan `last_service_date` masih kosong (belum pernah disetel/dicatat servisnya) atau `is_active = false`. Tidak memicu pengingat.
2. **`OVERDUE`:** Melewati masa tenggang (*grace period*), yaitu:
   * `km_remaining < -grace_km` (dengan `grace_km = min(100 km, 10% × interval_km)`), **ATAU**
   * `days_remaining < -3 hari`, **ATAU**
   * Untuk item berbasis siklus oli (`interval_oil_cycles`, misal Filter Oli): `oil_cycles_since_last > interval_oil_cycles`.
3. **`DUE`:** Sudah mencapai batas hingga masuk masa tenggang:
   * `-grace_km <= km_remaining <= 0`, **ATAU**
   * `-3 hari <= days_remaining <= 0`, **ATAU**
   * Untuk item berbasis siklus oli: `oil_cycles_since_last == interval_oil_cycles`.
4. **`WARNING`:** Mendekati batas target (belum mencapai 0):
   * `0 < km_remaining <= warning_km` (dengan `warning_km = warning_km_override` jika diisi, atau `max(15% × interval_km, 250 km)` untuk Oli Mesin dan `15% × interval_km` untuk komponen lain), **ATAU**
   * `0 < days_remaining <= warning_days` (dengan `warning_days = warning_days_override` jika diisi, default `14 hari`—misal `30 hari` untuk Pajak STNK), **ATAU**
   * Untuk item berbasis siklus oli: `oil_cycles_since_last == interval_oil_cycles - 1` sementara status komponen **Oli Mesin** berada pada `WARNING`, `DUE`, atau `OVERDUE`.
5. **`OK`:** Di atas seluruh ambang `WARNING`.

#### B. Dua Pemicu Notifikasi & Aturan Anti-Spam

1. **Event-Driven (Reactive):** Setiap kali pengguna mencatat BBM atau memperbarui odometer lewat Telegram/Web, sistem langsung mengevaluasi seluruh komponen aktif motor tersebut dan menyisipkan daftar ringkas komponen berstatus `WARNING`, `DUE`, atau `OVERDUE` pada respon balasan.
2. **Scheduled Job (Proactive — Phase 2):** Cron job mengecek komponen setiap jam, memproses pengguna yang memasuki `reminder_hour` sesuai `timezone` masing-masing (default pukul `08:00` lokal).
3. **Aturan Anti-Spam & Deduplikasi (Proactive):**
   * Notifikasi proaktif **hanya dikirim** jika terjadi **eskalasi status** dibanding `last_notified_status` (misal `OK → WARNING`, `WARNING → DUE`, atau `DUE → OVERDUE`), **ATAU**
   * Komponen masih berstatus `OVERDUE` dan sudah lewat **7 hari** sejak `last_notified_at` (pengingat ulang mingguan, bukan setiap hari).
   * **Snooze & Mute:** Pengguna dapat melakukan *Snooze* (tunda pengingat selama 7 hari via tombol inline Telegram atau Web) maupun menonaktifkan (`is_active = false`) komponen tertentu. Selama `now < snoozed_until`, item tersebut **disembunyikan** baik dari notifikasi **Proactive (Cron)** maupun dari daftar **Reactive Reminder** di pesan balasan `/bensin`, namun status kesehatannya tetap tampil transparan saat dicek lewat `/status` atau Web Dashboard.

---

## 4. Multi-Channel User Experience

### 4.1. Telegram Bot Specification (Fast Input & Alerts)

Dirancang untuk input cepat satu tangan di SPBU atau bengkel dengan dukungan angka lokal Indonesia.

#### A. Daftar Command Lengkap

| Command | Phase | Fungsi |
| --- | --- | --- |
| `/start [token]` | MVP | Sambutan awal atau memproses tautan akun via *deep-link* dari Web |
| `/link <kode>` | MVP | Menautkan akun Telegram menggunakan kode OTP 6–8 digit dari Web |
| `/unlink` | MVP | Memutuskan tautan akun Telegram (meminta konfirmasi) |
| `/motor [nama/angka]` | MVP | Menampilkan daftar motor & memilih motor aktif saat ini |
| `/bensin [args]` | MVP | Mencatat isi BBM (quick command atau mode tanya-jawab jika tanpa argumen) |
| `/oli` | MVP | *Conversational flow* mencatat ganti oli mesin (Inline Keyboard + input odo/merk/biaya) |
| `/status` | MVP | Ringkasan motor aktif: odometer terakhir, rata-rata BBM bulan ini, dan 5 item servis terdekat |
| `/undo` | MVP | Menampilkan ringkasan log terakhir milik user (BBM/servis) yang akan dihapus disertai tombol konfirmasi inline `[Ya, Hapus]` / `[Batal]` sebelum mengeksekusi penghapusan & rekalkulasi |
| `/cancel` | MVP | Membatalkan alur *conversational flow* yang sedang berjalan |
| `/help` | MVP | Daftar perintah dan contoh format penulisan |
| `/servis` | Phase 2 | *Conversational flow* mencatat servis komponen (mendukung pilih lebih dari 1 item dalam 1 sesi) |

#### B. Aturan Parsing Quick Command `/bensin`

Format: `/bensin <odo> <liter> [full|partial|e] [harga]`

* **Toleransi Format Angka:** Menerima titik maupun koma sebagai pemisah desimal pada liter (`4.2` atau `4,2`). Odometer menerima angka murni (`25400`) maupun pemisah ribuan (`25.400`).
* **Shorthand Harga:** `[harga]` merepresentasikan **total biaya** (IDR). Mendukung format `55000`, `55.000`, atau `55k` (otomatis dikonversi menjadi `55000`).
* **Default Parameter Status:** Jika `[full|partial|e]` dihilangkan (misal `/bensin 25400 4.2 55k`), sistem menganggap status default **`full`**, namun **wajib menampilkan label status tersebut di pesan konfirmasi** beserta tombol `[🔄 Ubah ke Partial]` jika ternyata salah.
* **Penentuan Mode `e`:** Token `e` menandai `is_reserve_marker = true` (mulai aktif kalkulasinya di Phase 2; di MVP tetap tersimpan sebagai `PARTIAL` dengan marker tercatat).

#### C. Contoh Respon Bot

**1. Respon Status `CALCULATED` (Full-to-Full / Cumulative Partial) + Reactive Alert:**
> 🏍️ **Vixion Harian** — ✅ **Log Bensin Tercatat!**
> • Odometer: `25.400 km` (+`195 km`)
> • Volume: `4,20 L` (`Full`)
> • Konsumsi: **`46,43 km/L`** (*AKTUAL*)
> • Biaya: `Rp55.000` (`Rp282/km`)
>
> ⚠️ **Pengingat Servis:**
> • **Oli Mesin (Full Synthetic):** Sisa **`180 km`** lagi (Target: `25.580 km`).
> • **Pelumasan Rantai:** Sudah lewat `40 km` (`DUE`)!
>
> `[✏️ Edit]` `[🗑️ Undo]` `[⏰ Snooze 7 Hari]`
>
> *(Catatan: Item selain Oli Mesin seperti `Pelumasan Rantai` dan tombol `[⏰ Snooze 7 Hari]` pada contoh di atas merupakan ilustrasi cakupan penuh yang aktif di Phase 2).*

**2. Respon Status `ACCUMULATING` (`PARTIAL`):**
> 🏍️ **Vixion Harian** — ✅ **Log Parsial Tercatat!**
> • Odometer: `25.520 km`
> • Volume: `2,50 L` (`Partial`) — *Total akumulasi pending: `2,50 L`*
> • Biaya: `Rp25.000`
> ℹ️ *Konsumsi $\text{km/L}$ akan dihitung otomatis saat pengisian **`Full`** berikutnya.*
>
> `[✏️ Edit]` `[🗑️ Undo]`

**3. Respon Status `BASELINE` (Pengisian Full Pertama / Setelah Reset Rantai):**
> 🏍️ **Vixion Harian** — ✅ **Titik Awal (`Baseline`) Ditetapkan!**
> • Odometer: `20.000 km` | Volume: `6,00 L` (`Full`)
> ℹ️ *Konsumsi $\text{km/L}$ akan mulai dihitung pada pengisian berikutnya.*
>
> `[✏️ Edit]` `[🗑️ Undo]`

#### D. Aturan State Machine (*Conversational Flow*)

* Jika `/bensin` dikirim tanpa parameter (atau parameter invalid), bot masuk ke alur tanya-jawab langkah demi langkah: `Odometer → Liter → Status (Full/Partial) → Biaya (opsional/Skip)`.
* State sesi disimpan di `telegram_sessions` dengan **TTL 15 menit**. Jika kedaluwarsa atau pengguna mengirim `/cancel`, sesi dibersihkan.
* Jika pengguna mengirim perintah motor (`/bensin`, `/oli`, `/servis`, atau `/status`) saat akun belum memiliki motor aktif (`default_vehicle_id = null`, misal baru menautkan Telegram sebelum menyelesaikan onboarding atau seluruh motor diarsipkan), bot membalas instruksi singkat untuk mendaftarkan/mengaktifkan motor di Web App terlebih dahulu.
* Seluruh pesan interaksi dengan tombol inline wajib mengirim *callback acknowledgement* agar indikator loading di klien Telegram segera hilang.

---

### 4.2. Web Application Specification (Dashboard & Management)

Dirancang *mobile-first* agar nyaman dibuka lewat browser HP maupun desktop, mencakup halaman utama berikut:

1. **Auth & Onboarding Wizard:** Register/Login, tambah motor pertama, auto-seed komponen, opsi input oli terakhir.
2. **Dashboard Utama:**
   * Pemilih motor aktif (*vehicle switcher*).
   * Kartu metrik utama: Rata-rata `km/L` keseluruhan & 30 hari terakhir (memisahkan secara tegas metrik **`AKTUAL`** vs **`ESTIMASI`**), total liter & pengeluaran BBM bulan berjalan, total biaya servis bulan berjalan, serta estimasi biaya per km.
   * *Health bar* status oli mesin & komponen terdekat (dengan kode warna sesuai 5 status kesehatan).
   * Tombol cepat **+ Catat Bensin** dan **+ Catat Servis/Oli**.
3. **Analitik & Grafik (Phase 2):**
   * Grafik garis tren $\text{km/L}$ dari waktu ke waktu (deteksi dini penurunan efisiensi mesin) dengan tooltip detail pengisian.
   * Grafik batang pengeluaran bulanan (BBM vs Oli & Suku Cadang) + ringkasan *Total Cost of Ownership* (TCO) per motor.
4. **Riwayat & CRUD (`Fuel Logs` & `Service Logs`):**
   * Tabel/daftar kronologis dengan filter tanggal, tipe pengisian, dan motor.
   * Fitur tambah (*backdated entry*), edit, dan hapus log (otomatis memicu *re-calculation* rantai BBM dan status perawatan terkait).
5. **Garage & Maintenance Setup:**
   * Tambah/edit/arsipkan motor (`is_archived` agar riwayat motor yang sudah dijual tetap tersimpan).
   * Kelola daftar komponen perawatan, atur interval custom, nonaktifkan komponen, lakukan *Snooze*, serta fitur **Catat Ganti Spidometer (Odometer Reset)**.
6. **Settings:** Kelola profil pengguna, `timezone`, ambang batas anomali & `warning`, serta status tautan akun Telegram (*Generate Link / OTP* dan *Unlink*).

---

## 5. Technical Architecture & SOLID Implementation

Agar Web App dan Telegram Bot berbagi satu sumber kebenaran (*single source of truth*) tanpa duplikasi aturan bisnis, sistem mengadopsi pola **Modular Monolith / Clean Architecture** yang *tech-agnostic*.

### 5.1. High-Level Architecture

```text
[ Web Frontend ] ────(REST / JSON API)────┐
                                          ├──► [ Application Services (Use Cases) ] ──► [ Core Domain ]
[ Telegram Bot ] ──(Webhook Adapter)──────┘                 │                                 │
                                                            ▼                                 ▼
                                                [ Infrastructure Layer ]          [ Pure Business Rules ]
                                                (DB Repos, Telegram API,          (Calculators, Validators,
                                                 Cron Scheduler, Events)           Reminder Policies)
```

* **Core Domain:** Tidak boleh memiliki ketergantungan pada framework web, ORM database, maupun library Telegram Bot SDK.
* **Domain Events:** Untuk menjaga dekupel antar modul, use case menerbitkan event internal seperti `FuelLogRecorded`, `FuelLogMutated` (edit/hapus), dan `ServiceLogRecorded`. Handler event kemudian memicu *re-calculation* berantai, sinkronisasi `current_odometer`, dan evaluasi pengingat reaktif secara terpisah.

### 5.2. Penerapan Prinsip SOLID

1. **Single Responsibility Principle (SRP)**
   * `FuelLogRecorder`: Khusus memvalidasi dan menyimpan log BBM.
   * `FuelChainRecalculator`: Khusus menyusun ulang urutan kronologis dan menghitung ulang status & $\text{km/L}$ saat terjadi sisipan *backdated*, edit, atau hapus.
   * `OdometerTracker`: Khusus memvalidasi aturan monotonik odometer, memperhitungkan `odometer_offset`, dan menyinkronkan `current_odometer`.
   * `MaintenanceEvaluator`: Khusus menghitung sisa KM/hari/siklus oli dan menetapkan status kesehatan (`UNINITIALIZED`, `OK`, `WARNING`, `DUE`, `OVERDUE`).
   * `TelegramCommandParser`: Khusus menerjemahkan pesan teks/callback Telegram menjadi DTO (*Data Transfer Object*) tanpa akses langsung ke database.

2. **Open/Closed Principle (OCP)**
   * Sistem terbuka untuk ekstensi metode hitung baru tanpa mengubah kode inti menggunakan **Strategy Pattern**:
     * Interface `IFuelCalculationStrategy` dengan implementasi:
       * `FullToFullStrategy`
       * `CumulativePartialStrategy`
       * `ReserveToReserveStrategy`
       * `EvEfficiencyStrategy` (ekstensi masa depan untuk $\text{Wh/km}$)
     * Interface `IReminderPolicy` (`DistancePolicy`, `TimePolicy`, `OilCyclePolicy`, `HybridPolicy`).

3. **Liskov Substitution Principle (LSP)**
   * Semua implementasi `INotificationChannel` (`TelegramNotifier`, `WebInAppNotifier`, `EmailNotifier`) mematuhi kontrak yang sama (`send(userId, alertPayload)`). `AlertDispatcher` memanggil seluruh *channel* secara polimorfik tanpa pemeriksaan tipe konkret.

4. **Interface Segregation Principle (ISP)**
   * Hindari satu interface raksasa `IMaintenanceService`. Pisahkan berdasarkan kebutuhan konsumen:
     * `IOdometerReader` (dipakai oleh modul analitik dan reminder).
     * `IOdometerUpdater` (dipakai oleh modul input bensin dan servis).
     * `ITrackableItem` vs `IResettableServiceItem`.

5. **Dependency Inversion Principle (DIP)**
   * Lapisan *Core Domain* dan *Application Services* hanya bergantung pada abstraksi (*Repository Interfaces*: `IFuelLogRepository`, `IVehicleRepository`, `IMaintenanceRepository`, `IUserRepository`), sementara implementasi database konkret berada di *Infrastructure Layer* dan di-inject melalui *Dependency Injection* (DI). Hal ini memastikan *unit test* logika perhitungan dapat dijalankan cepat secara *in-memory*.

---

## 6. Core Data Model (Ringkasan Entitas Lengkap)

Seluruh entitas menggunakan `id` (UUID atau BigInt auto-increment) dan timestamp UTC di penyimpanan, lalu dikonversi ke `users.timezone` saat presentasi.

1. **`users`**
   * `id`, `name`, `email` (unique), `password_hash`, `telegram_chat_id` (unique, nullable), `telegram_username` (nullable), `default_vehicle_id` (FK nullable → `vehicles`), `timezone` (default `'Asia/Jakarta'`), `currency` (default `'IDR'`), `distance_unit` (default `'KM'`), `reminder_hour` (int, default `8`), `anomaly_min_kmpl` (int, default `8`), `anomaly_max_kmpl` (int, default `100`), `created_at`, `updated_at`.
2. **`vehicles`**
   * `id`, `user_id` (FK), `name`, `brand`, `model`, `year`, `plate_number` (nullable), `type` (`MATIC`, `BEBEK`, `SPORT_MANUAL`, `ELECTRIC`), `cooling_type` (`AIR_COOLED`, `LIQUID_COOLED`), `tank_capacity` (float), `initial_odometer` (int), `current_odometer` (int — odometer tampilan spidometer saat ini), `odometer_offset` (int, default `0`), `is_archived` (boolean, default `false`), `created_at`, `updated_at`.
3. **`odometer_resets`** *(Phase 2 — Riwayat Ganti Spidometer)*
   * `id`, `vehicle_id` (FK), `previous_odometer` (int — angka terakhir spidometer lama), `new_odometer` (int — angka awal spidometer baru, biasanya `0`), `offset_added` (int — `previous_odometer - new_odometer`), `reset_at`, `notes`, `created_at`.
4. **`fuel_logs`**
   * `id`, `vehicle_id` (FK), `odometer` (int — angka terbaca di spidometer), `effective_odometer` (int — `odometer + odometer_offset_saat_itu`, dipakai untuk kalkulasi jarak & pengurutan), `liters` (decimal 6,2), `total_cost` (int, nullable), `price_per_liter` (int, nullable), `fuel_type` (nullable), `is_full` (boolean), `is_reserve_marker` (boolean, default `false`), `missed_previous` (boolean, default `false`), `calculation_status` (`BASELINE`, `CALCULATED`, `ACCUMULATING`, `ESTIMATED`, `VOID_CHAIN`), `km_per_liter` (decimal 6,2, nullable), `cost_per_km` (int, nullable), `resolved_by_log_id` (FK nullable → `fuel_logs`), `source` (`WEB`, `TELEGRAM`), `notes` (nullable), `logged_at`, `created_at`, `updated_at`.
5. **`maintenance_items`**
   * `id`, `vehicle_id` (FK), `name`, `category` (`OIL`, `PART`, `GENERAL`), `action_type` (`REPLACE`, `SERVICE`), `current_oil_base_type` (`MINERAL`, `SEMI_SYNTHETIC`, `FULL_SYNTHETIC`, `CUSTOM`, nullable — khusus kategori `OIL`, sinkron dengan log oli terbaru), `interval_km` (int, nullable), `interval_months` (int, nullable), `interval_oil_cycles` (int, nullable — khusus item seperti Filter Oli), `oil_cycles_since_last` (int, default `0`), `is_custom_interval_locked` (boolean, default `false`), `warning_km_override` (int, nullable), `warning_days_override` (int, nullable), `last_service_odo` (int nullable — dalam satuan `effective_odometer`), `last_service_date` (date nullable), `next_due_odo` (int nullable), `next_due_date` (date nullable), `last_notified_status` (enum nullable), `last_notified_at` (timestamp nullable), `is_custom` (boolean, default `false`), `is_active` (boolean, default `true`), `snoozed_until` (timestamp, nullable), `created_at`, `updated_at`.
6. **`service_sessions`** *(Phase 2 — Pengelompokan 1 Kunjungan Bengkel)*
   * `id`, `vehicle_id` (FK), `odometer` (int), `effective_odometer` (int), `workshop_name` (nullable), `labor_cost` (int, default `0`), `total_cost` (int, nullable), `notes` (nullable), `serviced_at`, `created_at`.
7. **`maintenance_logs`**
   * `id`, `maintenance_item_id` (FK), `vehicle_id` (FK), `service_session_id` (FK nullable), `odometer` (int), `effective_odometer` (int), `cost` (int, nullable), `oil_base_type` (`MINERAL`, `SEMI_SYNTHETIC`, `FULL_SYNTHETIC`, `CUSTOM`, nullable), `brand_or_spec` (nullable), `notes` (nullable), `source` (`WEB`, `TELEGRAM`), `serviced_at`, `created_at`, `updated_at`.
8. **`telegram_link_tokens`**
   * `id`, `user_id` (FK), `token_hash` (unique), `short_code_hash` (unique), `expires_at`, `used_at` (nullable), `created_at`.
9. **`telegram_sessions`**
   * `telegram_chat_id` (PK/unique), `user_id` (FK), `flow_type` (`BENSIN`, `OLI`, `SERVIS`, `UNDO`, `UNLINK`), `step` (string), `payload_json` (JSON), `expires_at`, `updated_at`.
10. **`notification_logs`**
    * `id`, `user_id` (FK), `vehicle_id` (FK), `maintenance_item_id` (FK), `channel` (`TELEGRAM`, `WEB`), `status_sent` (`WARNING`, `DUE`, `OVERDUE`), `sent_at`.
11. **`telegram_processed_updates`** *(atau cache key ber-TTL minimal 24 jam)*
    * `update_id` (PK/unique BigInt — dari Telegram Webhook), `processed_at` (timestamp). Menjamin *idempotency* jika Telegram mengirim ulang webhook yang sama.

---

## 7. Data Integrity, Recalculation Rules & Edge Cases

### 7.1. Aturan Odometer Monotonik & Urutan Kronologis

* **Validasi Monotonik:** Pada input normal (berdasarkan `logged_at` / `serviced_at`), nilai `effective_odometer` **tidak boleh lebih kecil** daripada log kronologis sebelumnya dan **tidak boleh lebih besar** daripada log kronologis sesudahnya (jika menyisipkan *backdated entry*).
* **Tie-Breaker Pengurutan:** Jika terdapat lebih dari satu pencatatan BBM pada tanggal/waktu (`logged_at`) yang sama persis, urutan kronologis resmi ditentukan oleh:
  $$\text{Order By: } \texttt{logged\_at ASC}, \; \texttt{effective\_odometer ASC}, \; \texttt{created\_at ASC}$$

### 7.2. Pipeline *Auto-Recalculation* (Backdated Input, Edit & Delete)

Setiap kali terjadi penambahan *backdated*, perubahan (`odometer`, `liters`, `total_cost`, `is_full`, `is_reserve_marker`, `missed_previous`, `logged_at`), atau penghapusan pada `fuel_logs`:

1. Sistem mengunci proses kalkulasi untuk `vehicle_id` terkait (mencegah *race condition* jika ada dua input bersamaan).
2. Mengambil rantai `fuel_logs` mulai dari titik `FULL` / `BASELINE` sebelum titik perubahan hingga log terbaru dalam urutan kronologis resmi.
3. Menjalankan ulang strategi perhitungan dari titik tersebut ke depan untuk memperbarui `calculation_status`, `km_per_liter`, `cost_per_km`, dan `resolved_by_log_id`.
4. Menghitung ulang `vehicles.current_odometer` dari nilai maksimum di seluruh sumber valid:
   $$\text{effective\_current\_odo} = \max\left(\text{initial\_odometer}, \max(\text{fuel\_logs}), \max(\text{maintenance\_logs})\right)$$
   lalu memperbarui tampilan `current_odometer = effective_current_odo - vehicle.odometer_offset`.
5. Mengevaluasi ulang seluruh status `maintenance_items` motor tersebut.

### 7.3. Mekanisme *Odometer Reset* (Ganti Spidometer) — Phase 2

Agar penggantian/kerusakan spidometer (angka kembali ke `0` atau nilai baru) tidak merusak jarak tempuh komponen yang sudah terpasang sebelum ganti spidometer:

* Sistem menyimpan `vehicles.odometer_offset` (akumulasi offset historis) dan mencatat peristiwa di `odometer_resets`.
* Setiap input log selalu menyimpan dua angka:
  * `odometer`: angka mentah yang dibaca pengguna di spidometer saat itu (tetap tampil akrab di UI).
  * `effective_odometer = odometer + current_offset`: angka jarak tempuh total sejati yang dipakai untuk seluruh rumus selisih jarak BBM dan `next_due_odo` komponen.
* **Contoh Kasus:** Spidometer lama rusak di angka `42.000 km`, lalu diganti spidometer baru mulai dari `0 km`. Sistem mencatat `offset_added = 42.000`. Saat pengguna isi bensin di spidometer baru pada angka `150 km`, sistem mencatat `odometer = 150` dan `effective_odometer = 42.150`. Jika komponen busi sebelumnya diganti di `40.000 km` dan intervalnya `10.000 km` (`next_due_odo = 50.000`), sisa jaraknya tetap dihitung akurat: `50.000 - 42.150 = 7.850 km`.

### 7.4. Rollback Log Perawatan

Jika pengguna menghapus atau mengedit `maintenance_logs` terbaru untuk suatu komponen:
* Sistem mencari log servis valid sebelumnya pada `maintenance_item_id` tersebut untuk mengembalikan `last_service_odo`, `last_service_date`, `next_due_odo`, dan `next_due_date`.
* Jika tidak ada log sebelumnya yang tersisa, komponen kembali ke status `UNINITIALIZED` (`last_service_odo = null`, `last_service_date = null`).

---

## 8. Non-Functional Requirements (NFRs)

### 8.1. Security
* **Autentikasi & Password:** Password wajib di-hash menggunakan algoritma modern yang kuat (`Argon2id` atau `bcrypt`). Sesi/JWT Web harus dilindungi (`HttpOnly`, `Secure`, `SameSite` cookie atau token bertanda tangan dengan masa kedaluwarsa jelas).
* **Keamanan Webhook Telegram:** Endpoint webhook Telegram wajib memverifikasi header `X-Telegram-Bot-Api-Secret-Token` agar request palsu di luar server Telegram langsung ditolak (`401/403`).
* **Isolasi Data (Authorization):** Setiap query atau mutasi pada Web API maupun Telegram handler wajib memvalidasi kepemilikan `vehicle.user_id === currentUser.id`.
* **Token & Rate Limiting:** Token linking (`telegram_link_tokens`) disimpan dalam bentuk hash dan dilindungi *rate limiting* pada endpoint login maupun command `/link` untuk mencegah *brute-force*.

### 8.2. Performance & Reliability
* **Latensi Webhook:** Pemrosesan command Telegram (termasuk evaluasi reminder reaktif) ditargetkan selesai dalam **$P_{95} < 1{,}5$ detik**.
* **Idempotensi Webhook:** Telegram dapat mengirim ulang *update* yang sama jika terjadi gangguan jaringan. Sistem wajib mendeteksi duplikasi `update_id` agar satu perintah `/bensin` tidak tercatat dua kali.
* **Skalabilitas Kueri:** Dashboard dan riwayat harus tetap responsif (< 500 ms) meskipun satu motor memiliki lebih dari `5.000` baris log dengan penggunaan pagination dan indeks pada `(vehicle_id, logged_at)` serta `(vehicle_id, effective_odometer)`.

### 8.3. Portability & Usability
* **Konfigurasi Berbasis Environment:** Parameter sensitif dan operasional (kunci rahasia, kredensial DB, token bot, secret cron, `REGISTRATION_ENABLED`) dipisahkan ke *environment variables* agar mudah di-deploy di platform cloud serverless maupun server lain.
* **Desain Responsif:** Antarmuka Web wajib *mobile-friendly* karena mayoritas pengguna mengaksesnya dari ponsel.
* **Observability:** Catat error dan proses cron menggunakan *structured logging* tanpa pernah mencetak password, token bot, atau secret token ke dalam log.

---

## 9. Phased Roadmap & MVP Acceptance Criteria

### 9.1. Phased Roadmap

* **Phase 1 (MVP — Core Fuel, Oil & Multi-Vehicle):**
  * Web Auth (`REGISTRATION_ENABLED` toggle) & Penautan akun Web ↔ Telegram (deep-link & OTP `/link`, `/unlink`).
  * Vehicle Onboarding + Auto-Seeding komponen (`UNINITIALIZED`) + Multi-Vehicle di Web & Telegram (`/motor`).
  * Fuel Tracking: *Full-to-Full* + *Cumulative Partial*, input via `liters` atau `total_cost / price_per_liter`, flag `missed_previous`, validasi kapasitas tangki & anomali konsumsi.
  * Oil Change Tracking (*Dual-Trigger* KM/Bulan + preset jenis oli) + auto-sync dari input BBM.
  * Telegram Bot MVP: `/start`, `/link`, `/unlink`, `/motor`, `/bensin` (quick + conversational fallback), `/oli`, `/status`, `/undo`, `/cancel`, `/help`.
  * Reactive Reminders setiap kali odometer diperbarui + Web Dashboard ringkas & CRUD Log dengan *auto-recalculation*.

* **Phase 2 (Full Maintenance, Proactive Alerts & Analytics):**
  * Pelacakan seluruh suku cadang + Custom Components + `service_sessions` (multi-item dalam satu nota) + trigger `interval_oil_cycles` untuk Filter Oli.
  * Metode *Reserve-to-Reserve (E-to-E)* berlabel **`ESTIMASI`**.
  * Scheduled Cron Reminders per-user `timezone` & `reminder_hour` dengan mekanisme anti-spam (eskalasi status + reminder 7 hari untuk `OVERDUE`) serta fitur *Snooze* 7 hari & Mute.
  * Halaman Analitik Web: Grafik tren $\text{km/L}$, pengeluaran bulanan, dan TCO.
  * Fitur **Odometer Reset** (`odometer_resets` & `odometer_offset`).

* **Phase 3 (Enhancement & Public Readiness):**
  * Ekspor laporan ke CSV/PDF & impor data historis dari CSV/Excel.
  * Eksperimen input via foto struk SPBU / spidometer (OCR).
  * Dukungan penuh tipe motor `ELECTRIC` ($\text{Wh/km}$ & pelacakan baterai/kampas rem).
  * Fitur kesiapan multi-user publik: verifikasi email, reset password via email, dan manajemen profil lanjutan.

### 9.2. Acceptance Criteria (MVP)

| Area | Skenario Pengujian (Given – When – Then) |
| --- | --- |
| **Account Linking** | **Given** user membuat token tautan di Web (TTL 10 menit), **When** user membuka deep-link atau mengirim `/link <kode>` di Telegram sebelum expired, **Then** akun Telegram tertaut 1-to-1 ke akun Web dan token tidak bisa dipakai ulang. |
| **Multi-Vehicle** | **Given** user memiliki 2 motor (*Vixion* aktif, *Vario* non-aktif), **When** user menjalankan `/motor` lalu memilih *Vario* dan mengirim `/bensin ...`, **Then** log BBM tercatat ke *Vario* tanpa memengaruhi odometer *Vixion*. |
| **Fuel Full-to-Full & Partial** | **Given** baseline `FULL` di `20.000 km`, **When** user input `2,5 L` `PARTIAL` di `20.150 km`, `2,0 L` `PARTIAL` di `20.280 km`, lalu `4,5 L` `FULL` di `20.420 km`, **Then** 2 log parsial berstatus `ACCUMULATING` dan log terakhir menghitung tepat `46,67 km/L` (`CALCULATED`). |
| **Missed Fill-up** | **Given** terdapat log `PARTIAL` yang masih `ACCUMULATING`, **When** user input `FULL` baru dengan flag `missed_previous = true`, **Then** log parsial sebelumnya berubah menjadi `VOID_CHAIN` dan log baru menjadi `BASELINE` tanpa menghitung `km/L`. |
| **Backdated & Edit/Delete** | **Given** rantai 3 log `FULL` berurutan, **When** user menyisipkan log *backdated* di tengah atau mengedit liter log ke-2 di Web, **Then** sistem menghitung ulang `km/L` pada log ke-2 dan log sesudahnya secara kronologis dan menyinkronkan `current_odometer`. |
| **Oil Dual-Trigger & Alert** | **Given** ganti oli `Full Synthetic` di `22.000 km` (target `25.500 km`), **When** user mencatat bensin di `25.300 km` (sisa `200 km`, masuk ambang `WARNING` $\le 250$ km), **Then** balasan input bensin otomatis menyertakan peringatan status `WARNING` oli mesin. |
| **Telegram Quick Input & Undo** | **Given** user tertaut dan mengirim `/bensin 25400 4,2 55k`, **When** bot memproses dalam $< 1{,}5$ detik, **Then** tersimpan sebagai `4,20 L`, biaya `Rp55.000`, status default `FULL`; dan jika user menekan `[🗑️ Undo]` atau `/undo`, log tersebut dihapus dan rantai dihitung ulang ke kondisi sebelumnya. |

---

## 10. Assumptions, Constraints & Risks

| Kategori | Asumsi / Risiko | Mitigasi |
| --- | --- | --- |
| **Perilaku Pengguna** | Pengguna sesekali lupa mencatat pengisian BBM di SPBU, yang dapat merusak akurasi rata-rata `km/L`. | Sediakan flag `missed_previous`, deteksi anomali otomatis (`< 8` atau `> 100 km/L`), dan opsi cepat untuk memutus rantai (*reset baseline*). |
| **Kualitas Input** | Salah ketik koma/titik atau lupa mengisi penuh saat memencet tombol cepat di SPBU. | Soft warning saat `liters > tank_capacity`, toleransi parsing `,`/`.` dan `55k`, serta tombol instan `[Edit]` dan `[Undo]` pada respon Telegram. |
| **Ketergantungan Pihak Ketiga** | Telegram Bot API bergantung pada konektivitas webhook dan kemungkinan *retry* saat jaringan bermasalah. | Terapkan *idempotency check* berbasis `update_id` dan verifikasi `X-Telegram-Bot-Api-Secret-Token`. |
| **Akurasi Metode Estimasi** | Metode *Reserve-to-Reserve (E-to-E)* bergantung pada konsistensi posisi motor saat indikator bensin berkedip. | Dipisahkan secara visual dengan label **`ESTIMASI`** dan tidak pernah digabung ke dalam statistik **`AKTUAL`** (*Full-to-Full*). |
