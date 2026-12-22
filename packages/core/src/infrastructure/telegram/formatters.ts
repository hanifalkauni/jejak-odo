import { InlineKeyboard } from 'grammy';
import { OIL_BASE_TYPES, type HealthStatus, type OilBaseType } from '@jejakodo/shared';
import type { DashboardView } from '../../application/dashboard/dashboard.usecase.js';
import type { RecordFuelLogResult } from '../../application/fuel/fuel-log.usecase.js';
import type {
  MaintenanceItemView,
  MaintenanceLogView,
  ServiceSessionView,
} from '../../application/maintenance/maintenance.usecase.js';
import type { UndoableLogSummary } from '../../application/telegram/telegram-link.usecase.js';
import type { VehicleView } from '../../application/vehicles/vehicle.usecase.js';
import type { AlertPayload } from '../../domain/ports/notification.port.js';
import type { VehicleRecord } from '../../domain/entities/vehicle.entity.js';
import { escapeHtmlText } from './command-parser.js';

export const CALLBACK_DATA = {
  fuelSetPartial: (logId: string) => `fl:part:${logId}`,
  fuelSetFull: (logId: string) => `fl:full:${logId}`,
  fuelSetMissed: (logId: string) => `fl:miss:${logId}`,
  fuelUndo: (logId: string) => `fl:undo:${logId}`,
  tankConfirm: 'fl:tank:confirm',
  tankCancel: 'fl:tank:cancel',
  fuelInteractiveFlag: (flag: 'full' | 'partial' | 'e') => `fl:step:${flag}`,
  vehicleSelect: (vehicleId: string) => `veh:sel:${vehicleId}`,
  oilBaseType: (baseType: OilBaseType) => `oil:type:${baseType}`,
  servisToggleItem: (itemId: string) => `srv:t:${itemId}`,
  servisNext: 'srv:next',
  servisCancel: 'srv:cancel',
  maintenanceSnooze7: (itemId: string) => `mi:snz7:${itemId}`,
  undoConfirmFuel: (logId: string) => `undo:cf:f:${logId}`,
  undoConfirmMaint: (logId: string) => `undo:cf:m:${logId}`,
  undoCancel: 'undo:cancel',
  unlinkConfirm: 'unlink:confirm',
  unlinkCancel: 'unlink:cancel',
} as const;

export type ParsedCallbackAction =
  | { readonly type: 'FUEL_SET_PARTIAL'; readonly logId: string }
  | { readonly type: 'FUEL_SET_FULL'; readonly logId: string }
  | { readonly type: 'FUEL_SET_MISSED'; readonly logId: string }
  | { readonly type: 'FUEL_UNDO'; readonly logId: string }
  | { readonly type: 'TANK_CONFIRM' }
  | { readonly type: 'TANK_CANCEL' }
  | { readonly type: 'FUEL_INTERACTIVE_FLAG'; readonly flag: 'full' | 'partial' | 'e' }
  | { readonly type: 'VEHICLE_SELECT'; readonly vehicleId: string }
  | { readonly type: 'OIL_TYPE_SELECT'; readonly oilBaseType: OilBaseType }
  | { readonly type: 'SERVIS_TOGGLE_ITEM'; readonly itemId: string }
  | { readonly type: 'SERVIS_NEXT' }
  | { readonly type: 'SERVIS_CANCEL' }
  | { readonly type: 'MAINTENANCE_SNOOZE_7'; readonly itemId: string }
  | { readonly type: 'UNDO_CONFIRM_FUEL'; readonly logId: string }
  | { readonly type: 'UNDO_CONFIRM_MAINT'; readonly logId: string }
  | { readonly type: 'UNDO_CANCEL' }
  | { readonly type: 'UNLINK_CONFIRM' }
  | { readonly type: 'UNLINK_CANCEL' };

export function parseCallbackData(raw: string): ParsedCallbackAction | null {
  if (raw === CALLBACK_DATA.tankConfirm) return { type: 'TANK_CONFIRM' };
  if (raw === CALLBACK_DATA.tankCancel) return { type: 'TANK_CANCEL' };
  if (raw === CALLBACK_DATA.servisNext) return { type: 'SERVIS_NEXT' };
  if (raw === CALLBACK_DATA.servisCancel) return { type: 'SERVIS_CANCEL' };
  if (raw === CALLBACK_DATA.undoCancel) return { type: 'UNDO_CANCEL' };
  if (raw === CALLBACK_DATA.unlinkConfirm) return { type: 'UNLINK_CONFIRM' };
  if (raw === CALLBACK_DATA.unlinkCancel) return { type: 'UNLINK_CANCEL' };

  if (raw.startsWith('fl:part:')) {
    return { type: 'FUEL_SET_PARTIAL', logId: raw.slice(8) };
  }
  if (raw.startsWith('fl:full:')) {
    return { type: 'FUEL_SET_FULL', logId: raw.slice(8) };
  }
  if (raw.startsWith('fl:miss:')) {
    return { type: 'FUEL_SET_MISSED', logId: raw.slice(8) };
  }
  if (raw.startsWith('fl:undo:')) {
    return { type: 'FUEL_UNDO', logId: raw.slice(8) };
  }
  if (raw.startsWith('fl:step:')) {
    const flag = raw.slice(8);
    if (flag === 'full' || flag === 'partial' || flag === 'e') {
      return { type: 'FUEL_INTERACTIVE_FLAG', flag };
    }
    return null;
  }
  if (raw.startsWith('veh:sel:')) {
    return { type: 'VEHICLE_SELECT', vehicleId: raw.slice(8) };
  }
  if (raw.startsWith('oil:type:')) {
    const baseType = raw.slice(9) as OilBaseType;
    if ((OIL_BASE_TYPES as ReadonlyArray<string>).includes(baseType)) {
      return { type: 'OIL_TYPE_SELECT', oilBaseType: baseType };
    }
    return null;
  }
  if (raw.startsWith('srv:t:')) {
    return { type: 'SERVIS_TOGGLE_ITEM', itemId: raw.slice(6) };
  }
  if (raw.startsWith('mi:snz7:')) {
    return { type: 'MAINTENANCE_SNOOZE_7', itemId: raw.slice(8) };
  }
  if (raw.startsWith('undo:cf:f:')) {
    return { type: 'UNDO_CONFIRM_FUEL', logId: raw.slice(10) };
  }
  if (raw.startsWith('undo:cf:m:')) {
    return { type: 'UNDO_CONFIRM_MAINT', logId: raw.slice(10) };
  }

  return null;
}

const numberFormatter = new Intl.NumberFormat('id-ID');

export function formatInt(value: number): string {
  return numberFormatter.format(Math.round(value));
}

export function formatDecimal(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatCurrency(amount: number, currency = 'IDR'): string {
  if (currency.toUpperCase() === 'IDR') {
    return `Rp ${formatInt(amount)}`;
  }
  return `${escapeHtmlText(currency)} ${formatInt(amount)}`;
}

export function healthIcon(status: HealthStatus): string {
  switch (status) {
    case 'OVERDUE':
      return '🔴';
    case 'DUE':
      return '🟠';
    case 'WARNING':
      return '🟡';
    case 'OK':
      return '🟢';
    case 'UNINITIALIZED':
      return '⚪';
  }
}

export function formatOilLabel(baseType: OilBaseType): string {
  switch (baseType) {
    case 'MINERAL':
      return 'Mineral (1.500 km / 2 bln)';
    case 'SEMI_SYNTHETIC':
      return 'Semi Synthetic (2.500 km / 3 bln)';
    case 'FULL_SYNTHETIC':
      return 'Full Synthetic (3.500 km / 5 bln)';
    case 'CUSTOM':
      return 'Custom (Ikuti interval saat ini)';
  }
}

export function formatUnlinkedPrompt(): string {
  return [
    '🔒 <b>Akun Telegram Belum Terhubung</b>',
    '',
    'Cara menghubungkan:',
    '1. Buka aplikasi web JejakOdo → menu <b>Pengaturan → Telegram</b>',
    '2. Klik <b>Buka Bot Telegram</b> untuk tautan otomatis, atau salin kode 6 karakter',
    '3. Kirim <code>/link KODE6CHAR</code> di chat ini',
  ].join('\n');
}

export function formatNoVehiclePrompt(): string {
  return [
    '🏍️ <b>Belum Ada Motor Aktif</b>',
    '',
    'Tambahkan motor pertama Anda melalui aplikasi web JejakOdo sebelum mencatat BBM atau servis.',
  ].join('\n');
}

export function formatWelcomeLinkedMessage(params: {
  name: string;
  activeVehicle: VehicleRecord | null;
  activeVehicleCount: number;
}): string {
  const motorLine = params.activeVehicle
    ? `🏍️ Motor aktif: <b>${escapeHtmlText(params.activeVehicle.name)}</b> (${formatInt(params.activeVehicle.currentOdometer)} km)`
    : '🏍️ Belum ada motor aktif — tambahkan motor di aplikasi web.';

  const lines = [
    `✅ <b>Berhasil terhubung!</b> Halo, ${escapeHtmlText(params.name)}.`,
    '',
    motorLine,
  ];

  if (params.activeVehicleCount > 1) {
    lines.push('Kirim /motor untuk ganti motor aktif.');
  }

  lines.push(
    '',
    '<b>Perintah Cepat</b>',
    '• <code>/bensin 25400 4.2</code> — catat isi bensin',
    '• /oli — catat ganti oli mesin',
    '• /status — ringkasan &amp; pengingat servis',
    '• /help — panduan lengkap perintah',
  );

  return lines.join('\n');
}

export function formatHelpMessage(): string {
  return [
    '📖 <b>Panduan Perintah JejakOdo Bot</b>',
    '',
    '<b>Akun &amp; Motor</b>',
    '• <code>/link KODE</code> — hubungkan chat ke akun web',
    '• /unlink — putuskan tautan Telegram',
    '• /motor atau <code>/motor 2</code> — pilih / ganti motor aktif',
    '',
    '<b>Catat BBM</b>',
    '• <code>/bensin &lt;odo&gt; &lt;liter&gt; [full|partial|e] [harga]</code>',
    '  Contoh cepat:',
    '  <code>/bensin 25400 4.2</code> (otomatis Full)',
    '  <code>/bensin 25.400 4,2 55k</code>',
    '  <code>/bensin 25400 2 partial 25.5k</code>',
    '  <code>/bensin 25400 4.0 e 50rb</code>',
    '• /bensin — mode tanya-jawab langkah demi langkah',
    '',
    '<b>Perawatan &amp; Riwayat</b>',
    '• /oli — catat ganti oli mesin dengan tombol jenis oli',
    '• /servis — catat kunjungan bengkel multi-komponen (1 nota)',
    '• /status — konsumsi BBM &amp; kesehatan komponen',
    '• /undo — batalkan catatan terakhir motor aktif',
    '• /cancel — batalkan sesi input yang berjalan',
  ].join('\n');
}

export function formatFuelSuccessMessage(params: {
  vehicleName: string;
  result: RecordFuelLogResult;
  currency: string;
}): string {
  const { fuelLog, distanceTraveled, warnings, reactiveReminders } = params.result;
  const motorLabel = escapeHtmlText(params.vehicleName);
  const lines: string[] = [];

  if (fuelLog.calculationStatus === 'CALCULATED') {
    lines.push(`⛽ <b>BBM Tercatat — ${motorLabel}</b>`, '');
    lines.push(`Odometer: <b>${formatInt(fuelLog.odometer)} km</b>`);
    lines.push(`Isi: <b>${formatDecimal(fuelLog.liters)} L</b> (${fuelLog.isFull ? 'Full Tank' : 'Terkalkulasi'})`);
    if (distanceTraveled !== null) {
      lines.push(`Jarak tempuh: <b>${formatInt(distanceTraveled)} km</b>`);
    }
    if (fuelLog.kmPerLiter !== null) {
      lines.push(`Konsumsi: <b>${formatDecimal(fuelLog.kmPerLiter)} km/L</b>`);
    }
    if (fuelLog.totalCost !== null) {
      const costPerKmText =
        fuelLog.costPerKm !== null ? ` (${formatCurrency(fuelLog.costPerKm, params.currency)}/km)` : '';
      lines.push(`Biaya: <b>${formatCurrency(fuelLog.totalCost, params.currency)}</b>${costPerKmText}`);
    }
  } else if (fuelLog.calculationStatus === 'ACCUMULATING') {
    lines.push(`⛽ <b>BBM Parsial Tercatat — ${motorLabel}</b>`, '');
    lines.push(`Odometer: <b>${formatInt(fuelLog.odometer)} km</b>`);
    lines.push(`Isi: <b>${formatDecimal(fuelLog.liters)} L</b>${fuelLog.isReserveMarker ? ' (Penanda Reserve E)' : ' (Partial)'}`);
    if (fuelLog.totalCost !== null) {
      lines.push(`Biaya: <b>${formatCurrency(fuelLog.totalCost, params.currency)}</b>`);
    }
    lines.push('');
    lines.push('ℹ️ <i>Liter diakumulasi dan akan otomatis dihitung pada pengisian Full berikutnya.</i>');
  } else if (fuelLog.calculationStatus === 'BASELINE') {
    lines.push(`📍 <b>Titik Awal BBM Tercatat — ${motorLabel}</b>`, '');
    lines.push(`Odometer: <b>${formatInt(fuelLog.odometer)} km</b>`);
    lines.push(`Isi: <b>${formatDecimal(fuelLog.liters)} L</b> (${fuelLog.isFull ? 'Full Tank' : 'Partial'})`);
    if (fuelLog.totalCost !== null) {
      lines.push(`Biaya: <b>${formatCurrency(fuelLog.totalCost, params.currency)}</b>`);
    }
    lines.push('');
    lines.push('ℹ️ <i>Ini catatan pertama Anda. Konsumsi km/L akan mulai tampil di pengisian Full berikutnya.</i>');
  } else if (fuelLog.calculationStatus === 'ESTIMATED') {
    lines.push(`⛽ <b>BBM Tercatat (ESTIMASI E-to-E) — ${motorLabel}</b>`, '');
    lines.push(`Odometer: <b>${formatInt(fuelLog.odometer)} km</b>`);
    lines.push(`Isi: <b>${formatDecimal(fuelLog.liters)} L</b> (Penanda Reserve E)`);
    if (distanceTraveled !== null) {
      lines.push(`Jarak tempuh: <b>${formatInt(distanceTraveled)} km</b>`);
    }
    if (fuelLog.kmPerLiter !== null) {
      lines.push(`Konsumsi (Estimasi): <b>${formatDecimal(fuelLog.kmPerLiter)} km/L</b>`);
    }
    if (fuelLog.totalCost !== null) {
      lines.push(`Biaya: <b>${formatCurrency(fuelLog.totalCost, params.currency)}</b>`);
    }
    lines.push('');
    lines.push('ℹ️ <i>Angka ESTIMASI ini dipisahkan dari rata-rata AKTUAL (Full-to-Full).</i>');
  } else {
    lines.push(`⛽ <b>BBM Tercatat (${fuelLog.calculationStatus}) — ${motorLabel}</b>`, '');
    lines.push(`Odometer: <b>${formatInt(fuelLog.odometer)} km</b> • Isi: <b>${formatDecimal(fuelLog.liters)} L</b>`);
  }

  if (warnings.includes('CONSUMPTION_ANOMALY')) {
    lines.push('');
    lines.push(
      '⚠️ <b>Anomali Konsumsi:</b> angka km/L berada di luar rentang normal Anda. Pastikan angka odometer, liter, atau status Full/Partial sudah benar.',
    );
  }

  if (reactiveReminders.length > 0) {
    lines.push('');
    lines.push('🔔 <b>Pengingat Servis:</b>');
    for (const reminder of reactiveReminders.slice(0, 3)) {
      const dueParts: string[] = [];
      if (reminder.kmRemaining !== null) {
        dueParts.push(
          reminder.kmRemaining <= 0
            ? `lewat ${formatInt(Math.abs(reminder.kmRemaining))} km`
            : `sisa ${formatInt(reminder.kmRemaining)} km`,
        );
      }
      if (reminder.daysRemaining !== null) {
        dueParts.push(
          reminder.daysRemaining <= 0
            ? `lewat ${Math.abs(reminder.daysRemaining)} hari`
            : `sisa ${reminder.daysRemaining} hari`,
        );
      }
      const detail = dueParts.length > 0 ? ` (${dueParts.join(', ')})` : '';
      lines.push(`${healthIcon(reminder.status)} ${escapeHtmlText(reminder.itemName)}${detail}`);
    }
  }

  return lines.join('\n');
}

export function formatFuelInlineKeyboard(fuelLog: {
  id: string;
  isFull: boolean;
  missedPrevious: boolean;
}): InlineKeyboard {
  const kb = new InlineKeyboard();
  if (fuelLog.isFull) {
    kb.text('Ubah ke Partial', CALLBACK_DATA.fuelSetPartial(fuelLog.id));
  } else {
    kb.text('Tandai Full', CALLBACK_DATA.fuelSetFull(fuelLog.id));
  }

  if (!fuelLog.missedPrevious) {
    kb.text('Tandai Terlewat', CALLBACK_DATA.fuelSetMissed(fuelLog.id));
  }
  kb.row().text('Undo Log Ini', CALLBACK_DATA.fuelUndo(fuelLog.id));
  return kb;
}

export function formatTankCapacityWarning(params: {
  liters: number;
  tankCapacity: number;
  vehicleName: string;
}): { text: string; keyboard: InlineKeyboard } {
  const text = [
    `⚠️ <b>Melebihi Kapasitas Tangki — ${escapeHtmlText(params.vehicleName)}</b>`,
    '',
    `Anda menginput <b>${formatDecimal(params.liters)} L</b>, sedangkan kapasitas tangki terdaftar adalah <b>${formatDecimal(params.tankCapacity)} L</b>.`,
    '',
    'Tetap simpan catatan ini?',
  ].join('\n');

  const keyboard = new InlineKeyboard()
    .text('Ya, Tetap Simpan', CALLBACK_DATA.tankConfirm)
    .text('Batalkan', CALLBACK_DATA.tankCancel);

  return { text, keyboard };
}

export function formatMotorListMessage(vehicles: ReadonlyArray<VehicleView>): {
  text: string;
  keyboard: InlineKeyboard;
} {
  const lines: string[] = ['🏍️ <b>Daftar Motor Aktif Anda:</b>', ''];
  const keyboard = new InlineKeyboard();

  vehicles.forEach((v, idx) => {
    const marker = v.isDefault ? ' ✅ <i>(Aktif)</i>' : '';
    const health = v.worstHealthStatus ? ` ${healthIcon(v.worstHealthStatus)}` : '';
    lines.push(
      `${idx + 1}. <b>${escapeHtmlText(v.name)}</b> (${escapeHtmlText(v.brand)} ${escapeHtmlText(v.model)}) — ${formatInt(v.currentOdometer)} km${health}${marker}`,
    );

    const buttonLabel = `${idx + 1}. ${v.name}${v.isDefault ? ' ✓' : ''}`.slice(0, 32);
    keyboard.text(buttonLabel, CALLBACK_DATA.vehicleSelect(v.id));
    if (idx % 2 === 1 || idx === vehicles.length - 1) {
      keyboard.row();
    }
  });

  lines.push('');
  lines.push('Pilih motor lewat tombol di bawah atau ketik <code>/motor &lt;nomor/nama&gt;</code>.');
  return { text: lines.join('\n'), keyboard };
}

export function formatOilTypeKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('Mineral (1.500 km)', CALLBACK_DATA.oilBaseType('MINERAL'))
    .text('Semi Synthetic (2.500 km)', CALLBACK_DATA.oilBaseType('SEMI_SYNTHETIC'))
    .row()
    .text('Full Synthetic (3.500 km)', CALLBACK_DATA.oilBaseType('FULL_SYNTHETIC'))
    .text('Custom (Tetap)', CALLBACK_DATA.oilBaseType('CUSTOM'));
}

export function formatOilLoggedMessage(params: {
  vehicleName: string;
  item: MaintenanceItemView;
  log: MaintenanceLogView;
  currency: string;
}): string {
  const lines = [
    `🛢️ <b>Ganti Oli Tercatat — ${escapeHtmlText(params.vehicleName)}</b>`,
    '',
    `Komponen: <b>${escapeHtmlText(params.item.name)}</b>`,
    `Odometer: <b>${formatInt(params.log.odometer)} km</b>`,
  ];

  if (params.log.oilBaseType) {
    lines.push(`Jenis Oli: <b>${escapeHtmlText(formatOilLabel(params.log.oilBaseType))}</b>`);
  }
  if (params.log.cost !== null) {
    lines.push(`Biaya: <b>${formatCurrency(params.log.cost, params.currency)}</b>`);
  }
  if (params.item.nextDueOdo !== null || params.item.nextDueDate !== null) {
    const nextParts: string[] = [];
    if (params.item.nextDueOdo !== null) {
      nextParts.push(`${formatInt(params.item.nextDueOdo)} km`);
    }
    if (params.item.nextDueDate !== null) {
      nextParts.push(params.item.nextDueDate);
    }
    lines.push(`Jadwal berikutnya: <b>${nextParts.join(' / ')}</b>`);
  }

  return lines.join('\n');
}

export function formatStatusMessage(params: {
  dashboard: DashboardView;
  items: ReadonlyArray<MaintenanceItemView>;
  currency: string;
}): string {
  const { vehicle, fuelMetrics, monthlySummary } = params.dashboard;
  const avgText =
    fuelMetrics.actual.overallAvgKmpl !== null
      ? `${formatDecimal(fuelMetrics.actual.overallAvgKmpl)} km/L`
      : 'Belum cukup data';
  const lastText =
    fuelMetrics.actual.lastFillKmpl !== null
      ? `${formatDecimal(fuelMetrics.actual.lastFillKmpl)} km/L`
      : '-';

  const lines = [
    `📊 <b>Status Motor: ${escapeHtmlText(vehicle.name)}</b>`,
    `${escapeHtmlText(vehicle.brand)} ${escapeHtmlText(vehicle.model)} | Odo: <b>${formatInt(vehicle.currentOdometer)} km</b>`,
    '',
    '<b>Konsumsi &amp; Pengeluaran</b>',
    `• Rata-rata BBM: <b>${avgText}</b> (Terakhir: ${lastText})`,
    `• Bulan ${escapeHtmlText(monthlySummary.month)}: <b>${formatCurrency(monthlySummary.totalSpend, params.currency)}</b> (${formatDecimal(monthlySummary.totalFuelLiters)} L BBM)`,
    '',
    '<b>Kesehatan Komponen</b>',
  ];

  if (params.items.length === 0) {
    lines.push('Belum ada item perawatan.');
  } else {
    for (const item of params.items.slice(0, 8)) {
      const rem: string[] = [];
      if (item.kmRemaining !== null) {
        rem.push(
          item.kmRemaining <= 0
            ? `lewat ${formatInt(Math.abs(item.kmRemaining))} km`
            : `sisa ${formatInt(item.kmRemaining)} km`,
        );
      }
      if (item.daysRemaining !== null) {
        rem.push(
          item.daysRemaining <= 0
            ? `lewat ${Math.abs(item.daysRemaining)} hr`
            : `sisa ${item.daysRemaining} hr`,
        );
      }
      const remText = rem.length > 0 ? ` — ${rem.join(', ')}` : '';
      lines.push(`${healthIcon(item.healthStatus)} <b>${escapeHtmlText(item.name)}</b>${remText}`);
    }
  }

  return lines.join('\n');
}

export function formatUndoConfirmPrompt(
  summary: UndoableLogSummary,
  currency: string,
): { text: string; keyboard: InlineKeyboard } {
  const lines: string[] = [
    `↩️ <b>Konfirmasi Hapus Catatan Terakhir — ${escapeHtmlText(summary.vehicleName)}</b>`,
    '',
  ];

  const keyboard = new InlineKeyboard();
  if (summary.kind === 'FUEL') {
    lines.push(`Jenis: <b>Catat BBM</b>`);
    lines.push(`Odometer: <b>${formatInt(summary.odometer)} km</b> | Isi: <b>${formatDecimal(summary.liters)} L</b>`);
    if (summary.totalCost !== null) {
      lines.push(`Biaya: <b>${formatCurrency(summary.totalCost, currency)}</b>`);
    }
    keyboard.text('Ya, Hapus Log BBM Ini', CALLBACK_DATA.undoConfirmFuel(summary.logId));
  } else {
    lines.push(`Jenis: <b>Perawatan (${escapeHtmlText(summary.itemName)})</b>`);
    lines.push(`Odometer: <b>${formatInt(summary.odometer)} km</b>`);
    if (summary.cost !== null) {
      lines.push(`Biaya: <b>${formatCurrency(summary.cost, currency)}</b>`);
    }
    keyboard.text('Ya, Hapus Log Servis Ini', CALLBACK_DATA.undoConfirmMaint(summary.logId));
  }

  lines.push('');
  lines.push('Odometer dan rantai perhitungan motor akan dihitung ulang otomatis.');
  keyboard.text('Batal', CALLBACK_DATA.undoCancel);

  return { text: lines.join('\n'), keyboard };
}

export function formatServisPickerMessage(params: {
  vehicleName: string;
  items: ReadonlyArray<MaintenanceItemView>;
  selectedIds: ReadonlyArray<string>;
}): { text: string; keyboard: InlineKeyboard } {
  const selectedSet = new Set(params.selectedIds);
  const text = [
    `🛠️ <b>Catat Nota Servis — ${escapeHtmlText(params.vehicleName)}</b>`,
    '',
    'Pilih satu atau lebih komponen yang dikerjakan di bengkel:',
    selectedSet.size > 0
      ? `<i>${selectedSet.size} komponen dipilih.</i>`
      : '<i>Belum ada komponen yang dipilih.</i>',
  ].join('\n');

  const keyboard = new InlineKeyboard();
  const displayItems = params.items.slice(0, 16);
  displayItems.forEach((item, idx) => {
    const mark = selectedSet.has(item.id) ? '☑️' : '⬜';
    const label = `${mark} ${item.name}`.slice(0, 32);
    keyboard.text(label, CALLBACK_DATA.servisToggleItem(item.id));
    if (idx % 2 === 1 || idx === displayItems.length - 1) {
      keyboard.row();
    }
  });

  keyboard.text(`Lanjut (${selectedSet.size} dipilih)`, CALLBACK_DATA.servisNext);
  keyboard.text('Batal', CALLBACK_DATA.servisCancel);

  return { text, keyboard };
}

export function formatServisSessionLoggedMessage(params: {
  vehicleName: string;
  session: ServiceSessionView;
  currency: string;
}): string {
  const lines = [
    `🛠️ <b>Nota Servis Tercatat — ${escapeHtmlText(params.vehicleName)}</b>`,
    '',
    `Odometer: <b>${formatInt(params.session.odometer)} km</b>`,
  ];

  if (params.session.workshopName) {
    lines.push(`Bengkel: <b>${escapeHtmlText(params.session.workshopName)}</b>`);
  }
  if (params.session.totalCost !== null) {
    lines.push(`Total Biaya: <b>${formatCurrency(params.session.totalCost, params.currency)}</b>`);
  }

  lines.push('', '<b>Komponen Dikerjakan:</b>');
  for (const log of params.session.logs) {
    lines.push(`• ${escapeHtmlText(log.itemName)}`);
  }

  return lines.join('\n');
}

function alertStatusLabel(status: 'WARNING' | 'DUE' | 'OVERDUE'): string {
  switch (status) {
    case 'OVERDUE':
      return 'OVERDUE';
    case 'DUE':
      return 'JATUH TEMPO';
    case 'WARNING':
      return 'MENDEKATI';
  }
}

export function formatProactiveReminderMessage(payload: AlertPayload): string {
  const lines = [
    `🔔 <b>Pengingat Perawatan — ${escapeHtmlText(payload.vehicleName)}</b>`,
    '',
    'Komponen berikut memerlukan perhatian Anda:',
    '',
  ];

  for (const item of payload.items) {
    const details: string[] = [];
    if (item.kmRemaining !== null) {
      details.push(
        item.kmRemaining <= 0
          ? `lewat ${formatInt(Math.abs(item.kmRemaining))} km`
          : `sisa ${formatInt(item.kmRemaining)} km`,
      );
    }
    if (item.daysRemaining !== null) {
      details.push(
        item.daysRemaining <= 0
          ? `lewat ${Math.abs(item.daysRemaining)} hari`
          : `sisa ${item.daysRemaining} hari`,
      );
    }
    const target: string[] = [];
    if (item.nextDueOdo !== null) {
      target.push(`${formatInt(item.nextDueOdo)} km`);
    }
    if (item.nextDueDate) {
      target.push(item.nextDueDate);
    }

    const detailText = details.length > 0 ? ` (${details.join(' / ')})` : '';
    const targetText = target.length > 0 ? `\n   Target: ${target.join(' • ')}` : '';
    lines.push(
      `${healthIcon(item.status)} <b>${escapeHtmlText(item.itemName)}</b> — <b>${alertStatusLabel(item.status)}</b>${detailText}${targetText}`,
    );
  }

  lines.push('');
  lines.push('Gunakan /oli atau /servis setelah selesai perawatan, atau tunda pengingat di bawah:');

  return lines.join('\n');
}

export function formatProactiveReminderKeyboard(payload: AlertPayload): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  const displayItems = payload.items.slice(0, 6);

  displayItems.forEach((item, index) => {
    const truncatedName =
      item.itemName.length > 22 ? `${item.itemName.slice(0, 21)}…` : item.itemName;
    keyboard.text(
      `🔕 Snooze 7 Hari — ${truncatedName}`,
      CALLBACK_DATA.maintenanceSnooze7(item.maintenanceItemId),
    );
    if (index < displayItems.length - 1) {
      keyboard.row();
    }
  });

  return keyboard;
}
