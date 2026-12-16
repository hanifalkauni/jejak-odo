import { describe, expect, it } from 'vitest';
import type { MaintenanceItemRecord } from '../entities/maintenance.entity.js';
import type { IIdGenerator } from '../ports/security.port.js';
import { MaintenanceEvaluator } from '../services/maintenance-evaluator.js';
import { VehicleSeeder, addMonthsToIsoDate } from '../services/vehicle-seeder.js';

function makeMaintenanceItem(
  overrides: Partial<MaintenanceItemRecord> = {},
): MaintenanceItemRecord {
  const now = new Date('2026-12-01T00:00:00.000Z');
  return {
    id: 'item-1',
    vehicleId: 'v1',
    name: 'Oli Mesin',
    category: 'OIL',
    actionType: 'REPLACE',
    currentOilBaseType: 'FULL_SYNTHETIC',
    intervalKm: 3500,
    intervalMonths: 5,
    intervalOilCycles: null,
    oilCyclesSinceLast: 0,
    isCustomIntervalLocked: false,
    warningKmOverride: null,
    warningDaysOverride: null,
    lastServiceOdo: 22000,
    lastServiceDate: '2026-09-01',
    nextDueOdo: 25500,
    nextDueDate: '2027-02-01',
    lastNotifiedStatus: null,
    lastNotifiedAt: null,
    isCustom: false,
    isActive: true,
    snoozedUntil: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

class SequentialIdGenerator implements IIdGenerator {
  private seq = 1;
  generateUuidV7(): string {
    const suffix = String(this.seq++).padStart(12, '0');
    return `01900000-0000-7000-8000-${suffix}`;
  }
}

describe('MaintenanceEvaluator & VehicleSeeder (UT-06 s/d UT-08)', () => {
  const evaluator = new MaintenanceEvaluator();
  const seeder = new VehicleSeeder();

  it('UT-06: evaluasi tetap akurat memakai effectiveCurrentOdo setelah ganti spidometer (offset 42000)', () => {
    const busi = makeMaintenanceItem({
      id: 'busi',
      name: 'Busi',
      category: 'PART',
      intervalKm: 10000,
      intervalMonths: 12,
      lastServiceOdo: 40000,
      nextDueOdo: 50000,
      lastServiceDate: '2026-06-01',
      nextDueDate: '2027-06-01',
    });

    // Display odo 150 km + offset 42000 = effectiveCurrentOdo 42150
    const res = evaluator.evaluateItem({
      item: busi,
      effectiveCurrentOdo: 42150,
      todayDate: '2026-12-16',
      nowUtc: new Date('2026-12-16T05:00:00.000Z'),
    });

    expect(res.kmRemaining).toBe(7850);
    expect(res.status).toBe('OK');
  });

  it('UT-07: evaluasi 5 status mutually exclusive (UNINITIALIZED, OK, WARNING, DUE, OVERDUE) & siklus Filter Oli', () => {
    const nowUtc = new Date('2026-12-16T05:00:00.000Z');
    const todayDate = '2026-12-16';

    const uninit = makeMaintenanceItem({
      lastServiceOdo: null,
      lastServiceDate: null,
      nextDueOdo: null,
      nextDueDate: null,
    });
    expect(
      evaluator.evaluateItem({ item: uninit, effectiveCurrentOdo: 25000, todayDate, nowUtc }).status,
    ).toBe('UNINITIALIZED');

    // Oli interval 3500: warningKm = max(525, 250) = 525, graceKm = min(100, 350) = 100
    const oli = makeMaintenanceItem();
    expect(
      evaluator.evaluateItem({ item: oli, effectiveCurrentOdo: 24900, todayDate, nowUtc }).status,
    ).toBe('OK');
    expect(
      evaluator.evaluateItem({ item: oli, effectiveCurrentOdo: 25000, todayDate, nowUtc }).status,
    ).toBe('WARNING');
    expect(
      evaluator.evaluateItem({ item: oli, effectiveCurrentOdo: 25500, todayDate, nowUtc }).status,
    ).toBe('DUE');
    expect(
      evaluator.evaluateItem({ item: oli, effectiveCurrentOdo: 25580, todayDate, nowUtc }).status,
    ).toBe('DUE'); // masih dalam graceKm 100
    expect(
      evaluator.evaluateItem({ item: oli, effectiveCurrentOdo: 25601, todayDate, nowUtc }).status,
    ).toBe('OVERDUE');

    // Time-based Pajak STNK dengan warningDaysOverride = 30
    const stnk = makeMaintenanceItem({
      id: 'stnk',
      name: 'Pajak STNK',
      category: 'GENERAL',
      actionType: 'SERVICE',
      intervalKm: null,
      intervalMonths: 12,
      warningDaysOverride: 30,
      lastServiceOdo: null,
      nextDueOdo: null,
      lastServiceDate: '2026-01-10',
      nextDueDate: '2027-01-10',
    });
    expect(
      evaluator.evaluateItem({ item: stnk, effectiveCurrentOdo: 25000, todayDate, nowUtc }).status,
    ).toBe('WARNING'); // 25 hari <= 30

    // Filter Oli siklus ke-1 saat Oli Mesin WARNING -> ikut WARNING; siklus ke-2 -> DUE
    const filterOliCycle1 = makeMaintenanceItem({
      id: 'filter-oli',
      name: 'Filter Oli',
      category: 'PART',
      intervalKm: 5000,
      intervalMonths: null,
      intervalOilCycles: 2,
      oilCyclesSinceLast: 1,
      lastServiceOdo: 22000,
      nextDueOdo: 27000,
      nextDueDate: null,
    });

    const evaluatedCycle1 = evaluator.evaluateVehicleItems({
      items: [oli, filterOliCycle1],
      effectiveCurrentOdo: 25300, // Oli WARNING (sisa 200 <= 525)
      todayDate,
      nowUtc,
    });
    expect(evaluatedCycle1[1]?.evaluation.status).toBe('WARNING');

    const filterOliCycle2 = { ...filterOliCycle1, oilCyclesSinceLast: 2 };
    const evaluatedCycle2 = evaluator.evaluateVehicleItems({
      items: [oli, filterOliCycle2],
      effectiveCurrentOdo: 24000,
      todayDate,
      nowUtc,
    });
    expect(evaluatedCycle2[1]?.evaluation.status).toBe('DUE');
  });

  it('UT-08: item yang sedang di-snooze disembunyikan dari filterReactiveAlerts', () => {
    const nowUtc = new Date('2026-12-16T05:00:00.000Z');
    const oliSnoozed = makeMaintenanceItem({
      id: 'oli',
      nextDueOdo: 25480,
      snoozedUntil: new Date('2026-12-23T05:00:00.000Z'),
    });
    const rantaiActive = makeMaintenanceItem({
      id: 'rantai',
      name: 'Pelumasan Rantai',
      category: 'GENERAL',
      actionType: 'SERVICE',
      intervalKm: 500,
      intervalMonths: 1,
      lastServiceOdo: 24950,
      nextDueOdo: 25450,
      lastServiceDate: '2026-12-01',
      nextDueDate: '2027-01-01',
    });

    const evaluated = evaluator.evaluateVehicleItems({
      items: [oliSnoozed, rantaiActive],
      effectiveCurrentOdo: 25480, // Oli DUE, Rantai DUE
      todayDate: '2026-12-16',
      nowUtc,
    });

    expect(evaluated[0]?.evaluation.status).toBe('DUE');
    expect(evaluated[0]?.evaluation.isSnoozed).toBe(true);

    const alerts = evaluator.filterReactiveAlerts(evaluated);
    expect(alerts.map((a) => a.maintenanceItemId)).toEqual(['rantai']);
  });

  it('VehicleSeeder auto-seed sesuai kategori motor & menerapkan initialOilChange dengan clamping tanggal', () => {
    const idGen = new SequentialIdGenerator();
    const now = new Date('2026-12-16T00:00:00.000Z');

    const maticItems = seeder.generateInitialMaintenanceItems({
      vehicleId: 'v-matic',
      vehicleType: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      now,
      idGenerator: idGen,
    });
    const maticNames = maticItems.map((i) => i.name);
    expect(maticNames).toContain('Oli Gardan');
    expect(maticNames).toContain('V-Belt & Roller');
    expect(maticNames).toContain('Air Radiator (Coolant)');
    expect(maticNames).not.toContain('Rantai & Gear Set');
    expect(maticItems.every((i) => i.lastServiceOdo === null && i.lastServiceDate === null)).toBe(
      true,
    );

    const oilItem = maticItems.find((i) => i.category === 'OIL')!;
    const updatedOil = seeder.applyServiceRecord({
      item: oilItem,
      effectiveOdo: 19500,
      servicedDate: '2026-09-30',
      oilBaseType: 'FULL_SYNTHETIC',
      updateIntervalToPreset: true,
      now,
    });

    expect(updatedOil.intervalKm).toBe(3500);
    expect(updatedOil.intervalMonths).toBe(5);
    expect(updatedOil.nextDueOdo).toBe(23000);
    expect(updatedOil.nextDueDate).toBe('2027-02-28'); // Clamping 30 Sep + 5 bulan -> 28 Feb 2027
    expect(addMonthsToIsoDate('2024-01-31', 1)).toBe('2024-02-29'); // Tahun kabisat
  });
});
