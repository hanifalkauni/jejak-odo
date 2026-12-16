import type {
  CoolingType,
  FuelCalculationStatus,
  HealthStatus,
  OilBaseType,
  VehicleType,
} from '@jejakodo/shared';

const intFormatter = new Intl.NumberFormat('id-ID');
const decimalFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return intFormatter.format(Math.round(value));
}

export function formatKm(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${intFormatter.format(Math.round(value))} km`;
}

export function formatLiters(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${decimalFormatter.format(value)} L`;
}

export function formatKmpl(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${decimalFormatter.format(value)} km/L`;
}

export function formatRupiah(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `Rp ${intFormatter.format(Math.round(value))}`;
}

export function formatDateId(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return '—';
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Mengonversi ISO timestamp menjadi nilai input `<input type="datetime-local" />` (waktu lokal browser).
 */
export function toLocalDatetimeInputValue(isoOrDate: string | Date = new Date()): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hour = pad(d.getHours());
  const min = pad(d.getMinutes());
  return `${year}-${month}-${day}T${hour}:${min}`;
}

export function localDatetimeToIso(localValue: string): string | undefined {
  if (!localValue.trim()) return undefined;
  const parsed = new Date(localValue);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export function vehicleTypeLabel(type: VehicleType): string {
  switch (type) {
    case 'MATIC':
      return 'Skuter Matik';
    case 'BEBEK':
      return 'Bebek / Cub';
    case 'SPORT_MANUAL':
      return 'Sport / Kopling';
    case 'ELECTRIC':
      return 'Motor Listrik';
  }
}

export function coolingTypeLabel(cooling: CoolingType): string {
  return cooling === 'LIQUID_COOLED' ? 'Radiator (Liquid)' : 'Udara (Air-Cooled)';
}

export function oilBaseTypeLabel(baseType: OilBaseType | null): string {
  switch (baseType) {
    case 'MINERAL':
      return 'Mineral (1.500 km / 2 bln)';
    case 'SEMI_SYNTHETIC':
      return 'Semi Synthetic (2.500 km / 3 bln)';
    case 'FULL_SYNTHETIC':
      return 'Full Synthetic (3.500 km / 5 bln)';
    case 'CUSTOM':
      return 'Custom';
    case null:
      return 'Belum diatur';
  }
}

export function healthStatusMeta(status: HealthStatus): {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'orange' | 'danger';
} {
  switch (status) {
    case 'OK':
      return { label: 'Sehat', tone: 'success' };
    case 'WARNING':
      return { label: 'Mendekati Jadwal', tone: 'warning' };
    case 'DUE':
      return { label: 'Waktunya Servis', tone: 'orange' };
    case 'OVERDUE':
      return { label: 'Terlambat', tone: 'danger' };
    case 'UNINITIALIZED':
      return { label: 'Belum Diatur', tone: 'neutral' };
  }
}

export function fuelStatusMeta(status: FuelCalculationStatus): {
  label: string;
  tone: 'neutral' | 'success' | 'warning' | 'orange' | 'danger';
} {
  switch (status) {
    case 'CALCULATED':
      return { label: 'Terkalkulasi', tone: 'success' };
    case 'BASELINE':
      return { label: 'Titik Awal', tone: 'neutral' };
    case 'ACCUMULATING':
      return { label: 'Akumulasi', tone: 'warning' };
    case 'ESTIMATED':
      return { label: 'Estimasi', tone: 'orange' };
    case 'VOID_CHAIN':
      return { label: 'Rantai Putus', tone: 'danger' };
  }
}

export function formatRemainingDetail(
  kmRemaining: number | null,
  daysRemaining: number | null,
): string {
  const parts: string[] = [];
  if (kmRemaining !== null) {
    parts.push(
      kmRemaining <= 0
        ? `lewat ${intFormatter.format(Math.abs(kmRemaining))} km`
        : `sisa ${intFormatter.format(kmRemaining)} km`,
    );
  }
  if (daysRemaining !== null) {
    parts.push(
      daysRemaining <= 0
        ? `lewat ${Math.abs(daysRemaining)} hari`
        : `sisa ${daysRemaining} hari`,
    );
  }
  return parts.length > 0 ? parts.join(' • ') : 'Belum ada riwayat servis';
}
