import { describe, expect, it } from 'vitest';
import type { FuelLogRecord } from '../entities/fuel-log.entity.js';
import type { OdometerResetRecord } from '../entities/vehicle.entity.js';
import { FuelChainRecalculator } from '../services/fuel-chain-recalculator.js';
import { OdometerTracker } from '../services/odometer-tracker.js';

function makeFuelLog(
  overrides: Partial<FuelLogRecord> & Pick<FuelLogRecord, 'id' | 'odometer' | 'liters' | 'isFull'>,
): FuelLogRecord {
  const now = new Date('2026-12-01T08:00:00.000Z');
  return {
    vehicleId: '01900000-0000-7000-8000-000000000001',
    effectiveOdometer: overrides.effectiveOdometer ?? overrides.odometer,
    totalCost: null,
    pricePerLiter: null,
    fuelType: null,
    isReserveMarker: false,
    missedPrevious: false,
    calculationStatus: 'ACCUMULATING',
    kmPerLiter: null,
    costPerKm: null,
    resolvedByLogId: null,
    source: 'WEB',
    notes: null,
    loggedAt: now,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const defaultOptions = {
  enableReserveStrategy: false,
  anomalyMinKmpl: 8,
  anomalyMaxKmpl: 100,
};

describe('FuelChainRecalculator & OdometerTracker (UT-01 s/d UT-05)', () => {
  const recalculator = new FuelChainRecalculator();
  const tracker = new OdometerTracker();

  it('UT-01: Full-to-Full normal menghitung km/L dan costPerKm akurat', () => {
    const logs: FuelLogRecord[] = [
      makeFuelLog({
        id: 'f1',
        odometer: 20000,
        liters: 5.0,
        isFull: true,
        totalCost: 65000,
        loggedAt: new Date('2026-12-01T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'f2',
        odometer: 20200,
        liters: 4.0,
        isFull: true,
        totalCost: 52000,
        loggedAt: new Date('2026-12-05T08:00:00.000Z'),
      }),
    ];

    const res = recalculator.recalculate(logs, defaultOptions);
    expect(res.orderedLogs[0]?.calculationStatus).toBe('BASELINE');
    expect(res.orderedLogs[0]?.kmPerLiter).toBeNull();
    expect(res.orderedLogs[1]?.calculationStatus).toBe('CALCULATED');
    expect(res.orderedLogs[1]?.kmPerLiter).toBe(50);
    expect(res.orderedLogs[1]?.costPerKm).toBe(260);
    expect(res.anomalyLogIds).toHaveLength(0);
  });

  it('UT-02: Cumulative Partial menghitung tepat 46.67 km/L sesuai simulasi PRD', () => {
    const logs: FuelLogRecord[] = [
      makeFuelLog({
        id: 'f1',
        odometer: 20000,
        liters: 6.0,
        isFull: true,
        totalCost: 78000,
        loggedAt: new Date('2026-12-01T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'f2',
        odometer: 20150,
        liters: 2.5,
        isFull: false,
        totalCost: 32500,
        loggedAt: new Date('2026-12-05T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'f3',
        odometer: 20280,
        liters: 2.0,
        isFull: false,
        totalCost: 26000,
        loggedAt: new Date('2026-12-08T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'f4',
        odometer: 20420,
        liters: 4.5,
        isFull: true,
        totalCost: 58500,
        loggedAt: new Date('2026-12-12T08:00:00.000Z'),
      }),
    ];

    const res = recalculator.recalculate(logs, defaultOptions);
    expect(res.orderedLogs[0]?.calculationStatus).toBe('BASELINE');
    expect(res.orderedLogs[1]?.calculationStatus).toBe('ACCUMULATING');
    expect(res.orderedLogs[1]?.resolvedByLogId).toBe('f4');
    expect(res.orderedLogs[2]?.calculationStatus).toBe('ACCUMULATING');
    expect(res.orderedLogs[2]?.resolvedByLogId).toBe('f4');
    expect(res.orderedLogs[3]?.calculationStatus).toBe('CALCULATED');
    expect(res.orderedLogs[3]?.kmPerLiter).toBe(46.67);
    expect(res.orderedLogs[3]?.costPerKm).toBe(Math.round((32500 + 26000 + 58500) / 420));
  });

  it('UT-03: Cold-Start Partial sebelum BASELINE FULL pertama berstatus VOID_CHAIN', () => {
    const logs: FuelLogRecord[] = [
      makeFuelLog({
        id: 'p1',
        odometer: 20050,
        liters: 2.0,
        isFull: false,
        loggedAt: new Date('2026-12-01T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'f1',
        odometer: 20150,
        liters: 5.0,
        isFull: true,
        loggedAt: new Date('2026-12-03T08:00:00.000Z'),
      }),
    ];

    const res = recalculator.recalculate(logs, defaultOptions);
    expect(res.orderedLogs[0]?.calculationStatus).toBe('VOID_CHAIN');
    expect(res.orderedLogs[1]?.calculationStatus).toBe('BASELINE');
    expect(res.orderedLogs[1]?.kmPerLiter).toBeNull();
  });

  it('UT-04: missed_previous = true memutus rantai ACCUMULATING dan mereset BASELINE', () => {
    const logs: FuelLogRecord[] = [
      makeFuelLog({
        id: 'f1',
        odometer: 20000,
        liters: 5.0,
        isFull: true,
        loggedAt: new Date('2026-12-01T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'p1',
        odometer: 20120,
        liters: 2.0,
        isFull: false,
        loggedAt: new Date('2026-12-03T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'f2',
        odometer: 20600,
        liters: 5.2,
        isFull: true,
        missedPrevious: true,
        loggedAt: new Date('2026-12-10T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'f3',
        odometer: 20800,
        liters: 4.0,
        isFull: true,
        loggedAt: new Date('2026-12-15T08:00:00.000Z'),
      }),
    ];

    const res = recalculator.recalculate(logs, defaultOptions);
    expect(res.orderedLogs[1]?.calculationStatus).toBe('VOID_CHAIN');
    expect(res.orderedLogs[1]?.resolvedByLogId).toBeNull();
    expect(res.orderedLogs[2]?.calculationStatus).toBe('BASELINE');
    expect(res.orderedLogs[3]?.calculationStatus).toBe('CALCULATED');
    expect(res.orderedLogs[3]?.kmPerLiter).toBe(50);
  });

  it('UT-05: backdated insert & tie-breaker timestamp sama mengurutkan ulang rantai dengan benar', () => {
    const sameTs = new Date('2026-12-05T08:00:00.000Z');
    const logs: FuelLogRecord[] = [
      makeFuelLog({
        id: 'f3',
        odometer: 20400,
        liters: 4.0,
        isFull: true,
        loggedAt: new Date('2026-12-10T08:00:00.000Z'),
      }),
      // Dua log di loggedAt yang sama, diinput terbalik
      makeFuelLog({
        id: 'f2b',
        odometer: 20220,
        liters: 2.0,
        isFull: true,
        loggedAt: sameTs,
        createdAt: new Date('2026-12-05T08:01:00.000Z'),
      }),
      makeFuelLog({
        id: 'f2a',
        odometer: 20120,
        liters: 2.5,
        isFull: false,
        loggedAt: sameTs,
        createdAt: new Date('2026-12-05T08:05:00.000Z'),
      }),
      makeFuelLog({
        id: 'f1',
        odometer: 20000,
        liters: 5.0,
        isFull: true,
        loggedAt: new Date('2026-12-01T08:00:00.000Z'),
      }),
    ];

    const res = recalculator.recalculate(logs, defaultOptions);
    expect(res.orderedLogs.map((l) => l.id)).toEqual(['f1', 'f2a', 'f2b', 'f3']);
    expect(res.orderedLogs[0]?.calculationStatus).toBe('BASELINE');
    expect(res.orderedLogs[1]?.calculationStatus).toBe('ACCUMULATING');
    expect(res.orderedLogs[1]?.resolvedByLogId).toBe('f2b');
    expect(res.orderedLogs[2]?.kmPerLiter).toBe(48.89); // 220 / 4.5
    expect(res.orderedLogs[3]?.kmPerLiter).toBe(45); // 180 / 4.0
  });

  it('mendeteksi anomali konsumsi (< 8 atau > 100 km/L)', () => {
    const logs: FuelLogRecord[] = [
      makeFuelLog({
        id: 'f1',
        odometer: 20000,
        liters: 5.0,
        isFull: true,
        loggedAt: new Date('2026-12-01T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'f2',
        odometer: 20600,
        liters: 4.0,
        isFull: true,
        loggedAt: new Date('2026-12-05T08:00:00.000Z'),
      }),
    ];

    const res = recalculator.recalculate(logs, defaultOptions);
    expect(res.orderedLogs[1]?.kmPerLiter).toBe(150);
    expect(res.anomalyLogIds).toEqual(['f2']);
  });

  it('Phase 2 ReserveToReserve menghitung E1..E2 tanpa memasukkan Liter E2', () => {
    const logs: FuelLogRecord[] = [
      makeFuelLog({
        id: 'e1',
        odometer: 10000,
        liters: 3.0,
        isFull: false,
        isReserveMarker: true,
        totalCost: 30000,
        loggedAt: new Date('2026-12-01T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'p1',
        odometer: 10100,
        liters: 1.5,
        isFull: false,
        isReserveMarker: false,
        totalCost: 15000,
        loggedAt: new Date('2026-12-04T08:00:00.000Z'),
      }),
      makeFuelLog({
        id: 'e2',
        odometer: 10180,
        liters: 4.0,
        isFull: false,
        isReserveMarker: true,
        totalCost: 40000,
        loggedAt: new Date('2026-12-08T08:00:00.000Z'),
      }),
    ];

    const res = recalculator.recalculate(logs, {
      ...defaultOptions,
      enableReserveStrategy: true,
    });

    expect(res.orderedLogs[0]?.calculationStatus).toBe('BASELINE');
    expect(res.orderedLogs[1]?.calculationStatus).toBe('ACCUMULATING');
    expect(res.orderedLogs[1]?.resolvedByLogId).toBe('e2');
    expect(res.orderedLogs[2]?.calculationStatus).toBe('ESTIMATED');
    expect(res.orderedLogs[2]?.kmPerLiter).toBe(40); // 180 / (3.0 + 1.5)
    expect(res.orderedLogs[2]?.costPerKm).toBe(Math.round((30000 + 15000) / 180));
  });

  it('OdometerTracker validasi monotonik, offset historis pra-reset, dan sync dengan maxResetEffectiveOdo', () => {
    const resets: OdometerResetRecord[] = [
      {
        id: 'r1',
        vehicleId: 'v1',
        previousOdometer: 42000,
        newOdometer: 0,
        offsetAdded: 42000,
        resetAt: new Date('2026-12-10T00:00:00.000Z'),
        notes: null,
        createdAt: new Date('2026-12-10T00:00:00.000Z'),
      },
    ];

    expect(
      tracker.computeEffectiveOdometer(41500, new Date('2026-12-08T00:00:00.000Z'), resets),
    ).toBe(41500);
    expect(
      tracker.computeEffectiveOdometer(150, new Date('2026-12-12T00:00:00.000Z'), resets),
    ).toBe(42150);

    expect(() =>
      tracker.validateMonotonic({
        effectiveOdometer: 25100,
        previousEffectiveOdo: 25250,
        nextEffectiveOdo: null,
      }),
    ).toThrowError(/tidak boleh lebih kecil/);

    const synced = tracker.computeSyncedCurrentOdometer({
      initialOdometer: 10000,
      odometerOffset: 42000,
      maxFuelEffectiveOdo: 41800,
      maxMaintEffectiveOdo: null,
      maxResetEffectiveOdo: 42050,
    });
    expect(synced.effectiveCurrentOdo).toBe(42050);
    expect(synced.displayCurrentOdo).toBe(50);
  });
});
