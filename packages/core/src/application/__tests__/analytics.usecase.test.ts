import { describe, expect, it } from 'vitest';
import type { FuelLogRecord } from '../../domain/entities/fuel-log.entity.js';
import type {
  MaintenanceItemRecord,
  MaintenanceLogRecord,
  ServiceSessionRecord,
} from '../../domain/entities/maintenance.entity.js';
import type { UserRecord } from '../../domain/entities/user.entity.js';
import type { OdometerResetRecord, VehicleRecord } from '../../domain/entities/vehicle.entity.js';
import type {
  RefreshTokenRecord,
  TelegramLinkTokenRecord,
  TelegramSessionRecord,
} from '../../domain/ports/repositories.port.js';
import type { IClock } from '../../domain/ports/security.port.js';
import type {
  IUnitOfWork,
  TransactionalRepositories,
} from '../../domain/ports/unit-of-work.port.js';
import { AnalyticsUseCase } from '../analytics/analytics.usecase.js';

function createAnalyticsTestEnv(nowIso: string) {
  const now = new Date(nowIso);
  const clock: IClock = {
    now: () => new Date(now.getTime()),
  };

  const user: UserRecord = {
    id: 'user-1',
    name: 'Tester',
    email: 'tester@example.com',
    passwordHash: 'hash',
    telegramChatId: null,
    telegramUsername: null,
    defaultVehicleId: 'veh-1',
    timezone: 'Asia/Jakarta',
    currency: 'IDR',
    distanceUnit: 'km',
    reminderHour: 8,
    anomalyMinKmpl: 8,
    anomalyMaxKmpl: 95,
    createdAt: now,
    updatedAt: now,
  };

  const vehicle: VehicleRecord = {
    id: 'veh-1',
    userId: 'user-1',
    name: 'Vario 160',
    brand: 'Honda',
    model: 'Vario 160',
    year: 2024,
    plateNumber: null,
    type: 'MATIC',
    coolingType: 'LIQUID_COOLED',
    tankCapacity: 5.5,
    initialOdometer: 10000,
    currentOdometer: 12000,
    odometerOffset: 500,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  };

  const store = {
    fuelLogs: [] as FuelLogRecord[],
    maintLogs: [] as MaintenanceLogRecord[],
    sessions: [] as ServiceSessionRecord[],
  };

  const repos: TransactionalRepositories = {
    users: {
      async findById(id) {
        return id === user.id ? user : null;
      },
      async findByEmail() {
        return null;
      },
      async findByTelegramChatId() {
        return null;
      },
      async findAllWithTelegramLinked() {
        return [];
      },
      async create(u) {
        return u;
      },
      async update() {
        return user;
      },
    },
    refreshTokens: {
      async create(t: RefreshTokenRecord) {
        return t;
      },
      async findByTokenHash() {
        return null;
      },
      async revokeById() {},
      async revokeAllForUser() {},
    },
    telegramLinkTokens: {
      async invalidatePendingForUser() {},
      async create(t: TelegramLinkTokenRecord) {
        return t;
      },
      async findValidByTokenHash() {
        return null;
      },
      async findValidByShortCodeHash() {
        return null;
      },
      async markUsed() {},
    },
    vehicles: {
      async findById(id) {
        return id === vehicle.id ? vehicle : null;
      },
      async findByIdForUser(id, userId) {
        return id === vehicle.id && userId === user.id ? vehicle : null;
      },
      async findAllByUser() {
        return [vehicle];
      },
      async findFirstActiveByUserExcluding() {
        return null;
      },
      async create(v) {
        return v;
      },
      async update() {
        return vehicle;
      },
      async delete() {},
      async getOdometerSnapshot() {
        return {
          initialOdometer: vehicle.initialOdometer,
          currentOdometer: vehicle.currentOdometer,
          odometerOffset: vehicle.odometerOffset,
          effectiveCurrentOdo: vehicle.currentOdometer + vehicle.odometerOffset,
        };
      },
      async updateCurrentOdometer() {},
    },
    odometerResets: {
      async findAllByVehicle(): Promise<OdometerResetRecord[]> {
        return [];
      },
      async getMaxEffectiveOdometer() {
        return null;
      },
      async create(r) {
        return r;
      },
    },
    fuelLogs: {
      async findById() {
        return null;
      },
      async findAllOrderedChronologically() {
        return store.fuelLogs;
      },
      async findPaginatedByVehicle() {
        return { items: [], total: 0 };
      },
      async getMaxEffectiveOdometer() {
        return null;
      },
      async create(l) {
        return l;
      },
      async update(id, patch) {
        return { id, ...patch } as FuelLogRecord;
      },
      async updateMany() {},
      async delete() {},
    },
    maintenanceItems: {
      async findItemsByVehicle(): Promise<MaintenanceItemRecord[]> {
        return [];
      },
      async findItemById() {
        return null;
      },
      async createItems(items) {
        return [...items];
      },
      async updateItem(id, patch) {
        return { id, ...patch } as MaintenanceItemRecord;
      },
      async findLogById() {
        return null;
      },
      async findLogsByItem() {
        return [];
      },
      async findLogsByVehicle() {
        return store.maintLogs;
      },
      async findPaginatedLogsByVehicle() {
        return { items: [], total: 0 };
      },
      async findLatestLogByItem() {
        return null;
      },
      async getMaxEffectiveOdometer() {
        return null;
      },
      async findSessionsByVehicle() {
        return store.sessions;
      },
      async createSession(s) {
        return s;
      },
      async createLog(l) {
        return l;
      },
      async updateLog(id, patch) {
        return { id, ...patch } as MaintenanceLogRecord;
      },
      async deleteLog() {},
    },
    notifications: {
      async create(n) {
        return n;
      },
    },
    telegram: {
      async hasProcessedUpdate() {
        return false;
      },
      async markProcessedUpdate() {
        return true;
      },
      async getSession(): Promise<TelegramSessionRecord | null> {
        return null;
      },
      async upsertSession() {},
      async deleteSession() {},
      async deleteSessionByUserId() {},
    },
  };

  const uow: IUnitOfWork = {
    async runInTransaction(work) {
      return work(repos);
    },
  };

  return {
    store,
    vehicle,
    analyticsUseCase: new AnalyticsUseCase({ uow, clock }),
  };
}

function makeFuelLog(overrides: Partial<FuelLogRecord> & { id: string; loggedAt: Date }): FuelLogRecord {
  return {
    vehicleId: 'veh-1',
    odometer: 10500,
    effectiveOdometer: 10500,
    liters: 4,
    totalCost: 50000,
    pricePerLiter: 12500,
    fuelType: 'Pertalite',
    isFull: true,
    isReserveMarker: false,
    missedPrevious: false,
    calculationStatus: 'CALCULATED',
    kmPerLiter: 45,
    costPerKm: 280,
    resolvedByLogId: null,
    source: 'WEB',
    notes: null,
    createdAt: overrides.loggedAt,
    updatedAt: overrides.loggedAt,
    ...overrides,
  };
}

describe('AnalyticsUseCase', () => {
  it('memfilter range fuel-trend dan memisahkan seri AKTUAL vs ESTIMASI', async () => {
    const env = createAnalyticsTestEnv('2026-12-22T05:00:00.000Z');
    env.store.fuelLogs = [
      // BASELINE (harus dieksklusi)
      makeFuelLog({
        id: 'init',
        loggedAt: new Date('2026-12-01T05:00:00.000Z'),
        calculationStatus: 'BASELINE',
        kmPerLiter: null,
        costPerKm: null,
      }),
      // ACCUMULATING (harus dieksklusi)
      makeFuelLog({
        id: 'partial',
        loggedAt: new Date('2026-12-05T05:00:00.000Z'),
        calculationStatus: 'ACCUMULATING',
        kmPerLiter: null,
        costPerKm: null,
      }),
      // Lebih dari 90 hari (hanya muncul di 1y / all)
      makeFuelLog({
        id: 'old-actual',
        loggedAt: new Date('2026-06-15T05:00:00.000Z'),
        calculationStatus: 'CALCULATED',
        kmPerLiter: 40,
        costPerKm: 310,
      }),
      // Dalam 30 hari — AKTUAL
      makeFuelLog({
        id: 'recent-actual',
        loggedAt: new Date('2026-12-10T05:00:00.000Z'),
        calculationStatus: 'CALCULATED',
        kmPerLiter: 48,
        costPerKm: 260,
      }),
      // Dalam 30 hari — ESTIMASI
      makeFuelLog({
        id: 'recent-est',
        loggedAt: new Date('2026-12-18T05:00:00.000Z'),
        calculationStatus: 'ESTIMATED',
        kmPerLiter: 38,
        costPerKm: 330,
      }),
    ];

    const res30d = await env.analyticsUseCase.getFuelTrend('user-1', 'veh-1', '30d');
    expect(res30d.points.map((p) => p.logId)).toEqual(['recent-actual', 'recent-est']);
    expect(res30d.summary).toEqual({
      actualAvgKmpl: 48,
      actualMinKmpl: 48,
      actualMaxKmpl: 48,
      actualCount: 1,
      avgCostPerKm: 260,
      estimatedAvgKmpl: 38,
      estimatedCount: 1,
    });

    const resAll = await env.analyticsUseCase.getFuelTrend('user-1', 'veh-1', 'all');
    expect(resAll.points.map((p) => p.logId)).toEqual([
      'old-actual',
      'recent-actual',
      'recent-est',
    ]);
    expect(resAll.summary.actualAvgKmpl).toBe(44);
    expect(resAll.summary.actualMinKmpl).toBe(40);
    expect(resAll.summary.actualMaxKmpl).toBe(48);
    expect(resAll.summary.estimatedAvgKmpl).toBe(38);
  });

  it('mengagregasi pengeluaran bulanan (termasuk laborCost) dan TCO lintas timezone', async () => {
    const env = createAnalyticsTestEnv('2026-12-22T05:00:00.000Z');
    env.store.fuelLogs = [
      // 2026-11-30 20:00 UTC = 2026-12-01 03:00 WIB -> harus masuk bulan 2026-12!
      makeFuelLog({
        id: 'f-dec-boundary',
        loggedAt: new Date('2026-11-30T20:00:00.000Z'),
        liters: 4.5,
        totalCost: 60000,
      }),
      // Di luar window 3 bulan (tetap harus masuk TCO all-time!)
      makeFuelLog({
        id: 'f-jan',
        loggedAt: new Date('2026-01-10T05:00:00.000Z'),
        liters: 5,
        totalCost: 65000,
      }),
    ];

    env.store.maintLogs = [
      {
        id: 'm1',
        maintenanceItemId: 'oil-1',
        vehicleId: 'veh-1',
        serviceSessionId: 's1',
        odometer: 12000,
        effectiveOdometer: 12500,
        cost: 85000,
        oilBaseType: 'FULL_SYNTHETIC',
        brandOrSpec: 'Motul',
        notes: null,
        source: 'WEB',
        servicedAt: new Date('2026-12-10T05:00:00.000Z'),
        createdAt: new Date('2026-12-10T05:00:00.000Z'),
        updatedAt: new Date('2026-12-10T05:00:00.000Z'),
      },
    ];

    env.store.sessions = [
      {
        id: 's1',
        vehicleId: 'veh-1',
        odometer: 12000,
        effectiveOdometer: 12500,
        workshopName: 'AHASS',
        laborCost: 35000,
        totalCost: 120000,
        notes: null,
        servicedAt: new Date('2026-12-10T05:00:00.000Z'),
        createdAt: new Date('2026-12-10T05:00:00.000Z'),
      },
    ];

    const res = await env.analyticsUseCase.getExpenses('user-1', 'veh-1', 3);
    expect(res.monthly.map((m) => m.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(res.monthly[2]).toEqual({
      month: '2026-12',
      fuelCost: 60000,
      fuelLiters: 4.5,
      maintenanceCost: 120000, // 85000 part + 35000 laborCost
      totalCost: 180000,
    });
    // Effective distance = (12000 + 500) - 10000 = 2500 km
    // TCO total = 60000 + 65000 + 85000 + 35000 = 245000
    expect(res.tcoTotal).toBe(245000);
    expect(res.tco).toEqual({
      fuelCost: 125000,
      maintenanceCost: 120000,
      totalCost: 245000,
      totalLiters: 9.5,
      totalTrackedDistanceKm: 2500,
      costPerKm: 98,
    });
  });

  it('memproses 5.000 log BBM dalam < 500ms', async () => {
    const env = createAnalyticsTestEnv('2026-12-22T05:00:00.000Z');
    const baseMs = new Date('2025-01-01T00:00:00.000Z').getTime();
    env.store.fuelLogs = Array.from({ length: 5000 }, (_, i) =>
      makeFuelLog({
        id: `log-${i}`,
        loggedAt: new Date(baseMs + i * 3_600_000),
        odometer: 10000 + i * 25,
        effectiveOdometer: 10000 + i * 25,
        kmPerLiter: 42 + (i % 8),
        costPerKm: 290,
      }),
    );

    const start = performance.now();
    const [trend, expenses] = await Promise.all([
      env.analyticsUseCase.getFuelTrend('user-1', 'veh-1', 'all'),
      env.analyticsUseCase.getExpenses('user-1', 'veh-1', 12),
    ]);
    const elapsedMs = performance.now() - start;

    expect(trend.points.length).toBe(5000);
    expect(expenses.tco.fuelCost).toBe(5000 * 50000);
    expect(elapsedMs).toBeLessThan(500);
  });
});
