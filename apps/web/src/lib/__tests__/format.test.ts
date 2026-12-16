import { describe, expect, it } from 'vitest';
import {
  formatKm,
  formatKmpl,
  formatLiters,
  formatRemainingDetail,
  formatRupiah,
  fuelStatusMeta,
  healthStatusMeta,
  localDatetimeToIso,
  toLocalDatetimeInputValue,
} from '../format';

describe('Web Formatters (apps/web)', () => {
  it('memformat satuan km, liter, km/L, dan Rupiah dengan konsisten', () => {
    expect(formatKm(25400)).toBe('25.400 km');
    expect(formatKm(null)).toBe('—');
    expect(formatLiters(4.2)).toBe('4,2 L');
    expect(formatKmpl(46.25)).toBe('46,25 km/L');
    expect(formatRupiah(55000)).toBe('Rp 55.000');
  });

  it('memformat sisa jarak dan hari perawatan', () => {
    expect(formatRemainingDetail(350, 12)).toBe('sisa 350 km • sisa 12 hari');
    expect(formatRemainingDetail(-120, 0)).toBe('lewat 120 km • lewat 0 hari');
    expect(formatRemainingDetail(null, null)).toBe('Belum ada riwayat servis');
  });

  it('memetakan metadata status kesehatan & BBM dengan tepat', () => {
    expect(healthStatusMeta('OVERDUE')).toEqual({ label: 'Terlambat', tone: 'danger' });
    expect(healthStatusMeta('OK')).toEqual({ label: 'Sehat', tone: 'success' });
    expect(fuelStatusMeta('CALCULATED')).toEqual({ label: 'Terkalkulasi', tone: 'success' });
    expect(fuelStatusMeta('VOID_CHAIN')).toEqual({ label: 'Rantai Putus', tone: 'danger' });
  });

  it('mengonversi datetime-local <-> ISO secara aman', () => {
    const sampleDate = new Date('2026-12-16T04:30:00.000Z');
    const localInput = toLocalDatetimeInputValue(sampleDate);
    expect(localInput).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    const backToIso = localDatetimeToIso(localInput);
    expect(backToIso).toBeTruthy();
    expect(localDatetimeToIso('')).toBeUndefined();
  });
});
