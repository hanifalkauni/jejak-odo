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
  NotificationLogRecord,
  RefreshTokenRecord,
  TelegramLinkTokenRecord,
  TelegramSessionRecord,
} from '../../domain/ports/repositories.port.js';
import type { IClock } from '../../domain/ports/security.port.js';
import type {
  IUnitOfWork,
  TransactionalRepositories,
} from '../../domain/ports/unit-of-work.port.js';
import { FuelChainRecalculator } from '../../domain/services/fuel-chain-recalculator.js';
import { MaintenanceEvaluator } from '../../domain/services/maintenance-evaluator.js';
import { OdometerTracker } from '../../domain/services/odometer-tracker.js';
import { VehicleSeeder } from '../../domain/services/vehicle-seeder.js';
import { InMemoryDomainEventBus } from '../../infrastructure/events/in-memory-event-bus.js';
import { Argon2idHasher } from '../../infrastructure/security/argon2-hasher.js';
import { JwtTokenService, NodeCryptoService } from '../../infrastructure/security/jwt-token.service.js';
import { UuidV7Generator } from '../../infrastructure/security/uuid-v7.generator.js';
import { AuthUseCase } from '../auth/auth.usecase.js';
import { DashboardUseCase } from '../dashboard/dashboard.usecase.js';
import { FuelLogUseCase } from '../fuel/fuel-log.usecase.js';
import { MaintenanceUseCase } from '../maintenance/maintenance.usecase.js';
import { OdometerResetUseCase } from '../vehicles/odometer-reset.usecase.js';
import { VehicleUseCase } from '../vehicles/vehicle.usecase.js';

class MutableClock implements IClock {
  constructor(private current: Date = new Date('2026-12-16T05:00:00.000Z')) {}
  now(): Date {
    return new Date(this.current.getTime());
  }
  set(dateIso: string): void {
    this.current = new Date(dateIso);
  }
}

function createFullInMemoryEnv(options?: { enableReserveStrategy?: boolean }) {
  const store = {
    users: new Map<string, UserRecord>(),
    refreshTokens: new Map<string, RefreshTokenRecord>(),
    linkTokens: new Map<string, TelegramLinkTokenRecord>(),
    vehicles: new Map<string, VehicleRecord>(),
    odometerResets: new Map<string, OdometerResetRecord>(),
    fuelLogs: new Map<string, FuelLogRecord>(),
    items: new Map<string, MaintenanceItemRecord>(),
    maintLogs: new Map<string, MaintenanceLogRecord>(),
    sessions: new Map<string, ServiceSessionRecord>(),
    tgSessions: new Map<number, TelegramSessionRecord>(),
  };

  const repos: TransactionalRepositories = {
    users: {
      async findById(id) {
        return store.users.get(id) ?? null;
      },
      async findByEmail(email) {
        return [...store.users.values()].find((u) => u.email === email.toLowerCase()) ?? null;
      },
      async findByTelegramChatId(chatId) {
        return [...store.users.values()].find((u) => u.telegramChatId === chatId) ?? null;
      },
      async findAllWithTelegramLinked() {
        return [...store.users.values()].filter((u) => u.telegramChatId !== null);
      },
      async create(user) {
        store.users.set(user.id, user);
        return user;
      },
      async update(id, patch) {
        const next = { ...store.users.get(id)!, ...patch };
        store.users.set(id, next);
        return next;
      },
    },
    refreshTokens: {
      async create(t) {
        store.refreshTokens.set(t.id, t);
        return t;
      },
      async findByTokenHash(h) {
        return [...store.refreshTokens.values()].find((t) => t.tokenHash === h) ?? null;
      },
      async revokeById(id, revokedAt) {
        const cur = store.refreshTokens.get(id);
        if (cur) store.refreshTokens.set(id, { ...cur, revokedAt });
      },
      async revokeAllForUser() {},
    },
    telegramLinkTokens: {
      async invalidatePendingForUser() {},
      async create(t) {
        store.linkTokens.set(t.id, t);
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
        return store.vehicles.get(id) ?? null;
      },
      async findByIdForUser(id, userId) {
        const v = store.vehicles.get(id);
        return v && v.userId === userId ? v : null;
      },
      async findAllByUser(userId, includeArchived = false) {
        return [...store.vehicles.values()].filter(
          (v) => v.userId === userId && (includeArchived || !v.isArchived),
        );
      },
      async findFirstActiveByUserExcluding(userId, excludeId) {
        return (
          [...store.vehicles.values()].find(
            (v) => v.userId === userId && !v.isArchived && v.id !== excludeId,
          ) ?? null
        );
      },
      async create(v) {
        store.vehicles.set(v.id, v);
        return v;
      },
      async update(id, patch) {
        const next = { ...store.vehicles.get(id)!, ...patch };
        store.vehicles.set(id, next);
        return next;
      },
      async delete(id) {
        store.vehicles.delete(id);
      },
      async getOdometerSnapshot(vehicleId) {
        const v = store.vehicles.get(vehicleId);
        if (!v) return null;
        return {
          initialOdometer: v.initialOdometer,
          currentOdometer: v.currentOdometer,
          odometerOffset: v.odometerOffset,
          effectiveCurrentOdo: v.currentOdometer + v.odometerOffset,
        };
      },
      async updateCurrentOdometer(vehicleId, displayOdo) {
        const v = store.vehicles.get(vehicleId);
        if (v) store.vehicles.set(vehicleId, { ...v, currentOdometer: displayOdo });
      },
    },
    odometerResets: {
      async findAllByVehicle(vehicleId): Promise<OdometerResetRecord[]> {
        return [...store.odometerResets.values()]
          .filter((r) => r.vehicleId === vehicleId)
          .sort((a, b) => a.resetAt.getTime() - b.resetAt.getTime());
      },
      async getMaxEffectiveOdometer(vehicleId) {
        const resets = [...store.odometerResets.values()]
          .filter((r) => r.vehicleId === vehicleId)
          .sort((a, b) => a.resetAt.getTime() - b.resetAt.getTime());
        if (resets.length === 0) return null;
        let offset = 0;
        let maxEff = 0;
        for (const r of resets) {
          offset += r.offsetAdded;
          maxEff = Math.max(maxEff, offset + r.newOdometer);
        }
        return maxEff;
      },
      async create(r) {
        store.odometerResets.set(r.id, r);
        return r;
      },
    },
    fuelLogs: {
      async findById(id) {
        return store.fuelLogs.get(id) ?? null;
      },
      async findAllOrderedChronologically(vehicleId) {
        return [...store.fuelLogs.values()]
          .filter((l) => l.vehicleId === vehicleId)
          .sort((a, b) => {
            const diff = a.loggedAt.getTime() - b.loggedAt.getTime();
            if (diff !== 0) return diff;
            const odo = a.effectiveOdometer - b.effectiveOdometer;
            if (odo !== 0) return odo;
            return a.createdAt.getTime() - b.createdAt.getTime();
          });
      },
      async findPaginatedByVehicle(vehicleId, query) {
        const filtered = [...store.fuelLogs.values()]
          .filter((l) => l.vehicleId === vehicleId)
          .filter((l) => (!query.from ? true : l.loggedAt >= query.from))
          .filter((l) => (!query.to ? true : l.loggedAt <= query.to))
          .filter((l) => (!query.status ? true : l.calculationStatus === query.status))
          .sort((a, b) => b.loggedAt.getTime() - a.loggedAt.getTime());
        const start = (query.page - 1) * query.limit;
        return {
          items: filtered.slice(start, start + query.limit),
          total: filtered.length,
        };
      },
      async getMaxEffectiveOdometer(vehicleId) {
        const list = [...store.fuelLogs.values()].filter((l) => l.vehicleId === vehicleId);
        return list.length > 0 ? Math.max(...list.map((l) => l.effectiveOdometer)) : null;
      },
      async create(log) {
        store.fuelLogs.set(log.id, log);
        return log;
      },
      async update(id, patch) {
        const next = { ...store.fuelLogs.get(id)!, ...patch };
        store.fuelLogs.set(id, next);
        return next;
      },
      async updateMany(updates) {
        for (const u of updates) {
          const cur = store.fuelLogs.get(u.id);
          if (cur) store.fuelLogs.set(u.id, { ...cur, ...u.patch });
        }
      },
      async delete(id) {
        store.fuelLogs.delete(id);
      },
    },
    maintenanceItems: {
      async findItemsByVehicle(vehicleId, includeInactive = false) {
        return [...store.items.values()].filter(
          (i) => i.vehicleId === vehicleId && (includeInactive || i.isActive),
        );
      },
      async findItemById(id) {
        return store.items.get(id) ?? null;
      },
      async createItems(items) {
        for (const item of items) store.items.set(item.id, item);
        return [...items];
      },
      async updateItem(id, patch) {
        const next = { ...store.items.get(id)!, ...patch };
        store.items.set(id, next);
        return next;
      },
      async findLogById(id) {
        return store.maintLogs.get(id) ?? null;
      },
      async findLogsByItem(itemId) {
        return [...store.maintLogs.values()]
          .filter((l) => l.maintenanceItemId === itemId)
          .sort((a, b) => b.servicedAt.getTime() - a.servicedAt.getTime());
      },
      async findLogsByVehicle(vehicleId) {
        return [...store.maintLogs.values()]
          .filter((l) => l.vehicleId === vehicleId)
          .sort((a, b) => b.servicedAt.getTime() - a.servicedAt.getTime());
      },
      async findPaginatedLogsByVehicle(vehicleId, query) {
        const filtered = [...store.maintLogs.values()]
          .filter((l) => l.vehicleId === vehicleId)
          .filter((l) =>
            query.maintenanceItemId ? l.maintenanceItemId === query.maintenanceItemId : true,
          )
          .sort((a, b) => b.servicedAt.getTime() - a.servicedAt.getTime());
        const start = (query.page - 1) * query.limit;
        return {
          items: filtered.slice(start, start + query.limit),
          total: filtered.length,
        };
      },
      async findLatestLogByItem(itemId) {
        const sorted = [...store.maintLogs.values()]
          .filter((l) => l.maintenanceItemId === itemId)
          .sort((a, b) => b.servicedAt.getTime() - a.servicedAt.getTime());
        return sorted[0] ?? null;
      },
      async getMaxEffectiveOdometer(vehicleId) {
        const list = [...store.maintLogs.values()].filter((l) => l.vehicleId === vehicleId);
        return list.length > 0 ? Math.max(...list.map((l) => l.effectiveOdometer)) : null;
      },
      async findSessionsByVehicle(vehicleId) {
        return [...store.sessions.values()]
          .filter((s) => s.vehicleId === vehicleId)
          .sort((a, b) => b.servicedAt.getTime() - a.servicedAt.getTime());
      },
      async createSession(s: ServiceSessionRecord) {
        store.sessions.set(s.id, s);
        return s;
      },
      async createLog(log) {
        store.maintLogs.set(log.id, log);
        return log;
      },
      async updateLog(id, patch) {
        const next = { ...store.maintLogs.get(id)!, ...patch };
        store.maintLogs.set(id, next);
        return next;
      },
      async deleteLog(id) {
        store.maintLogs.delete(id);
      },
    },
    notifications: {
      async create(n: NotificationLogRecord) {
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
      async getSession() {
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

  const clock = new MutableClock();
  const idGen = new UuidV7Generator();
  const eventBus = new InMemoryDomainEventBus();
  const seeder = new VehicleSeeder();
  const evaluator = new MaintenanceEvaluator();
  const odometerTracker = new OdometerTracker();
  const recalculator = new FuelChainRecalculator();

  const authUseCase = new AuthUseCase({
    uow,
    hasher: new Argon2idHasher(),
    tokenService: new JwtTokenService('super-secret-jwt-key-at-least-32-chars', 900),
    crypto: new NodeCryptoService(),
    idGen,
    clock,
    registrationEnabled: true,
    refreshTokenTtlDays: 30,
  });

  const vehicleUseCase = new VehicleUseCase({ uow, seeder, evaluator, idGen, clock });
  const odometerResetUseCase = new OdometerResetUseCase({
    uow,
    eventBus,
    odometerTracker,
    idGen,
    clock,
  });
  const fuelLogUseCase = new FuelLogUseCase({
    uow,
    eventBus,
    recalculator,
    odometerTracker,
    evaluator,
    idGen,
    clock,
    enableReserveStrategy: options?.enableReserveStrategy ?? false,
  });
  const maintenanceUseCase = new MaintenanceUseCase({
    uow,
    eventBus,
    seeder,
    evaluator,
    odometerTracker,
    idGen,
    clock,
  });
  const dashboardUseCase = new DashboardUseCase({ uow, evaluator, clock });

  return {
    store,
    clock,
    eventBus,
    authUseCase,
    vehicleUseCase,
    odometerResetUseCase,
    fuelLogUseCase,
    maintenanceUseCase,
    dashboardUseCase,
  };
}

describe('M1.4 FuelLogUseCase, MaintenanceUseCase & DashboardUseCase', () => {
  it('FuelLogUseCase: derivasi liter, tank capacity warning 422, monotonik, reactive reminder & edit/delete rollback', async () => {
    const env = createFullInMemoryEnv();
    const { user } = await env.authUseCase.register({
      name: 'Hanif',
      email: 'hanif@example.com',
      password: 'StrongPassword123!',
      timezone: 'Asia/Jakarta',
    });

    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Vixion Harian',
      brand: 'Yamaha',
      model: 'Vixion R',
      year: 2018,
      type: 'SPORT_MANUAL',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 11,
      initialOdometer: 20000,
      initialOilChange: {
        odometer: 20000,
        servicedAt: '2026-12-01',
        oilBaseType: 'FULL_SYNTHETIC',
      },
    });

    // 1. Baseline FULL pakai totalCost & pricePerLiter (tanpa liters eksplisit)
    const f1 = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 20000,
      totalCost: 65000,
      pricePerLiter: 13000,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      loggedAt: '2026-12-01T08:00:00.000Z',
      confirmWarnings: false,
    });
    expect(f1.fuelLog.liters).toBe(5);
    expect(f1.fuelLog.calculationStatus).toBe('BASELINE');

    // 2. Soft warning melebihi tank capacity (12 L > 11 L)
    await expect(
      env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
        odometer: 20500,
        liters: 12,
        isFull: true,
        isReserveMarker: false,
        missedPrevious: false,
        loggedAt: '2026-12-05T08:00:00.000Z',
        confirmWarnings: false,
      }),
    ).rejects.toMatchObject({ code: 'TANK_CAPACITY_WARNING', statusCode: 422 });

    // 3. Input valid pada 23.300 km (sisa oli 200 km -> WARNING <= 525 km) + trigger reactive reminder
    const f2 = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 23300,
      liters: 6.0,
      totalCost: 78000,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      loggedAt: '2026-12-10T08:00:00.000Z',
      confirmWarnings: false,
    });
    expect(f2.fuelLog.calculationStatus).toBe('CALCULATED');
    expect(f2.warnings).toEqual(['CONSUMPTION_ANOMALY']); // 3300 / 6 = 550 km/L > 100
    expect(f2.reactiveReminders.some((r) => r.itemName === 'Oli Mesin' && r.status === 'WARNING')).toBe(
      true,
    );

    // 4. Pelanggaran monotonik (odometer mundur di tanggal lebih baru)
    await expect(
      env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
        odometer: 23100,
        liters: 3.0,
        isFull: true,
        isReserveMarker: false,
        missedPrevious: false,
        loggedAt: '2026-12-12T08:00:00.000Z',
        confirmWarnings: false,
      }),
    ).rejects.toMatchObject({ code: 'ODOMETER_MONOTONIC_VIOLATION', statusCode: 422 });

    // 5. Hapus f2 -> current_odometer rollback ke 20000
    const deleted = await env.fuelLogUseCase.deleteFuelLog(user.id, vehicle.id, f2.fuelLog.id);
    expect(deleted.newCurrentOdometer).toBe(20000);
  });

  it('MaintenanceUseCase & DashboardUseCase: oil cycle tracking, rollback UNINITIALIZED & metrik dashboard', async () => {
    const env = createFullInMemoryEnv();
    const { user } = await env.authUseCase.register({
      name: 'Hanif',
      email: 'hanif@example.com',
      password: 'StrongPassword123!',
      timezone: 'Asia/Jakarta',
    });

    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Vario Harian',
      brand: 'Honda',
      model: 'Vario 160',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 5.5,
      initialOdometer: 10000,
    });

    const items = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id);
    const oilItem = items.find((i) => i.category === 'OIL')!;
    const filterOli = items.find((i) => i.name === 'Filter Oli')!;
    expect(oilItem.healthStatus).toBe('UNINITIALIZED');

    // Catat ganti oli #1 di 10.500 km (Full Synthetic -> interval 3500 km / 5 bulan)
    const oilLog1 = await env.maintenanceUseCase.recordMaintenanceLog(user.id, vehicle.id, {
      maintenanceItemId: oilItem.id,
      odometer: 10500,
      servicedAt: '2026-12-02T08:00:00.000Z',
      cost: 95000,
      oilBaseType: 'FULL_SYNTHETIC',
      brandOrSpec: 'Motul Scooter Power',
      updateIntervalToPreset: true,
    });

    expect(oilLog1.item.nextDueOdo).toBe(14000);
    expect(oilLog1.item.healthStatus).toBe('OK');

    // Filter Oli (intervalOilCycles = 2) harus bertambah oilCyclesSinceLast menjadi 1
    const itemsAfterOil = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id);
    expect(itemsAfterOil.find((i) => i.id === filterOli.id)?.oilCyclesSinceLast).toBe(1);

    // Tambah 2 fuel log di bulan Desember 2026 untuk menguji Dashboard
    await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10500,
      liters: 4.0,
      totalCost: 52000,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      loggedAt: '2026-12-03T08:00:00.000Z',
      confirmWarnings: false,
    });
    await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10680,
      liters: 4.0,
      totalCost: 52000,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      loggedAt: '2026-12-10T08:00:00.000Z',
      confirmWarnings: false,
    });

    const dash = await env.dashboardUseCase.getDashboard(user.id, vehicle.id);
    expect(dash.fuelMetrics.actual.overallAvgKmpl).toBe(45);
    expect(dash.fuelMetrics.actual.avgCostPerKm).toBe(289);
    expect(dash.fuelMetrics.estimated.overallAvgKmpl).toBeNull();
    expect(dash.monthlySummary.month).toBe('2026-12');
    expect(dash.monthlySummary.totalFuelLiters).toBe(8);
    expect(dash.monthlySummary.totalFuelCost).toBe(104000);
    expect(dash.monthlySummary.totalMaintenanceCost).toBe(95000);
    expect(dash.monthlySummary.totalSpend).toBe(199000);

    // Hapus oilLog1 -> Oli Mesin rollback ke UNINITIALIZED, Filter Oli oilCyclesSinceLast rollback ke 0
    await env.maintenanceUseCase.deleteMaintenanceLog(user.id, vehicle.id, oilLog1.log.id);
    const itemsAfterDelete = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id);
    expect(itemsAfterDelete.find((i) => i.id === oilItem.id)?.healthStatus).toBe('UNINITIALIZED');
    expect(itemsAfterDelete.find((i) => i.id === filterOli.id)?.oilCyclesSinceLast).toBe(0);
  });

  it('menyertakan log hari yang sama pada filter to YYYY-MM-DD dan menghitung ulang pricePerLiter saat edit', async () => {
    const env = createFullInMemoryEnv();
    const { user } = await env.authUseCase.register({
      name: 'Regresi Filter',
      email: 'regresi-fuel@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'NMAX Test',
      brand: 'Yamaha',
      model: 'NMAX 155',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 7.1,
      initialOdometer: 1000,
    });

    const recorded = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 1100,
      liters: 4.0,
      totalCost: 40000,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      loggedAt: '2026-12-16T14:30:00.000Z',
      confirmWarnings: false,
    });
    expect(recorded.fuelLog.pricePerLiter).toBe(10000);

    // Filter tanggal hari yang sama (YYYY-MM-DD) harus menangkap log pukul 14:30 UTC
    const sameDay = await env.fuelLogUseCase.listFuelLogs(user.id, vehicle.id, {
      page: 1,
      limit: 10,
      from: '2026-12-16',
      to: '2026-12-16',
    });
    expect(sameDay.items).toHaveLength(1);
    expect(sameDay.items[0]?.id).toBe(recorded.fuelLog.id);

    // Edit totalCost -> pricePerLiter otomatis terhitung ulang (60000 / 4.0 = 15000)
    const editedCost = await env.fuelLogUseCase.updateFuelLog(
      user.id,
      vehicle.id,
      recorded.fuelLog.id,
      { totalCost: 60000, confirmWarnings: true },
    );
    expect(editedCost.fuelLog.totalCost).toBe(60000);
    expect(editedCost.fuelLog.pricePerLiter).toBe(15000);
  });

  it('M2.1: custom item, mute, service_sessions multi-item + laborCost dashboard, dan siklus Filter Oli deterministik', async () => {
    const env = createFullInMemoryEnv();
    const { user } = await env.authUseCase.register({
      name: 'Rider M21',
      email: 'm21@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Vario 160 M21',
      brand: 'Honda',
      model: 'Vario 160',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 5.5,
      initialOdometer: 10000,
    });

    // 1. Custom item + ubah actionType & mute
    const customItem = await env.maintenanceUseCase.createMaintenanceItem(user.id, vehicle.id, {
      name: 'Roller CVT',
      category: 'PART',
      actionType: 'REPLACE',
      intervalKm: 12000,
      intervalMonths: 12,
    });
    expect(customItem.isCustom).toBe(true);
    expect(customItem.isActive).toBe(true);

    const updatedCustom = await env.maintenanceUseCase.updateMaintenanceItem(
      user.id,
      vehicle.id,
      customItem.id,
      { actionType: 'SERVICE', isActive: false },
    );
    expect(updatedCustom.actionType).toBe('SERVICE');
    expect(updatedCustom.isActive).toBe(false);

    // 2. Service Session multi-item (Oli Mesin + Filter Oli + Busi + Biaya Jasa 35.000)
    const activeItems = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id, false);
    const oilItem = activeItems.find((i) => i.category === 'OIL')!;
    const filterOli = activeItems.find((i) => i.name === 'Filter Oli')!;
    const busi = activeItems.find((i) => i.name === 'Busi')!;

    const sessionRes = await env.maintenanceUseCase.recordServiceSession(
      user.id,
      vehicle.id,
      {
        odometer: 12000,
        servicedAt: '2026-12-01T08:00:00.000Z',
        workshopName: 'Bengkel Resmi',
        laborCost: 35000,
        notes: 'Servis berkala',
        items: [
          {
            maintenanceItemId: oilItem.id,
            cost: 85000,
            oilBaseType: 'FULL_SYNTHETIC',
            updateIntervalToPreset: true,
          },
          { maintenanceItemId: filterOli.id, cost: 25000, updateIntervalToPreset: true },
          { maintenanceItemId: busi.id, cost: 20000, updateIntervalToPreset: true },
        ],
      },
      'WEB',
    );

    expect(sessionRes.session.logs).toHaveLength(3);
    expect(sessionRes.session.totalCost).toBe(165000); // 35k jasa + 85k + 25k + 20k

    // Dashboard menghitung totalMaintenanceCost termasuk laborCost
    const dash = await env.dashboardUseCase.getDashboard(user.id, vehicle.id);
    expect(dash.monthlySummary.totalMaintenanceCost).toBe(165000);
    expect(dash.monthlySummary.totalSpend).toBe(165000);

    // Filter Oli yang diganti bersamaan dengan oli harus tetap 0 siklus
    const afterSessionItems = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id);
    expect(afterSessionItems.find((i) => i.id === filterOli.id)?.oilCyclesSinceLast).toBe(0);

    // Ganti Oli Mesin sendiri 2x berturut-turut -> oilCyclesSinceLast menjadi 2 (trigger DUE/WARNING)
    const oilOnly1 = await env.maintenanceUseCase.recordMaintenanceLog(user.id, vehicle.id, {
      maintenanceItemId: oilItem.id,
      odometer: 15500,
      servicedAt: '2026-12-10T08:00:00.000Z',
      oilBaseType: 'FULL_SYNTHETIC',
      updateIntervalToPreset: true,
    });
    const oilOnly2 = await env.maintenanceUseCase.recordMaintenanceLog(user.id, vehicle.id, {
      maintenanceItemId: oilItem.id,
      odometer: 19000,
      servicedAt: '2026-12-15T08:00:00.000Z',
      oilBaseType: 'FULL_SYNTHETIC',
      updateIntervalToPreset: true,
    });
    expect(oilOnly1.item.oilCyclesSinceLast).toBe(0);
    expect(oilOnly2.log.odometer).toBe(19000);

    const afterTwoOils = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id);
    const updatedFilter = afterTwoOils.find((i) => i.id === filterOli.id)!;
    expect(updatedFilter.oilCyclesSinceLast).toBe(2);
    expect(['WARNING', 'DUE', 'OVERDUE']).toContain(updatedFilter.healthStatus);

    // Hapus oilOnly2 -> oilCyclesSinceLast rollback deterministik ke 1
    await env.maintenanceUseCase.deleteMaintenanceLog(user.id, vehicle.id, oilOnly2.log.id);
    const afterRollback = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id);
    expect(afterRollback.find((i) => i.id === filterOli.id)?.oilCyclesSinceLast).toBe(1);
  });

  it('M2.2: Reserve-to-Reserve (ESTIMASI) tidak mencampuri rata-rata AKTUAL di dashboard', async () => {
    const env = createFullInMemoryEnv({ enableReserveStrategy: true });
    const { user } = await env.authUseCase.register({
      name: 'Rider E2E',
      email: 'm22-reserve@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Supra Reserve',
      brand: 'Honda',
      model: 'Supra X 125',
      year: 2022,
      type: 'BEBEK',
      coolingType: 'AIR_COOLED',
      tankCapacity: 4.0,
      initialOdometer: 10000,
    });

    const r1 = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10000,
      liters: 3.0,
      isFull: false,
      isReserveMarker: true,
      missedPrevious: false,
      loggedAt: '2026-12-01T08:00:00.000Z',
      confirmWarnings: false,
    });
    expect(r1.fuelLog.calculationStatus).toBe('BASELINE');

    const mid = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10120,
      liters: 2.0,
      isFull: false,
      isReserveMarker: false,
      missedPrevious: false,
      loggedAt: '2026-12-03T08:00:00.000Z',
      confirmWarnings: false,
    });
    expect(mid.fuelLog.calculationStatus).toBe('ACCUMULATING');

    const r2 = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10250,
      liters: 3.5,
      isFull: false,
      isReserveMarker: true,
      missedPrevious: false,
      loggedAt: '2026-12-06T08:00:00.000Z',
      confirmWarnings: false,
    });
    // (10250 - 10000) / (3.0 + 2.0) = 250 / 5.0 = 50 km/L ESTIMATED
    expect(r2.fuelLog.calculationStatus).toBe('ESTIMATED');
    expect(r2.fuelLog.kmPerLiter).toBe(50);

    const dash = await env.dashboardUseCase.getDashboard(user.id, vehicle.id);
    expect(dash.fuelMetrics.estimated.overallAvgKmpl).toBe(50);
    expect(dash.fuelMetrics.actual.overallAvgKmpl).toBeNull();
  });

  it('M2.2: Odometer Reset menjaga sisa jarak servis & offset historis log backdated pra-reset', async () => {
    const env = createFullInMemoryEnv({ enableReserveStrategy: true });
    const { user } = await env.authUseCase.register({
      name: 'Rider Reset',
      email: 'm22-reset@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Tiger Reset',
      brand: 'Honda',
      model: 'Tiger Revo',
      year: 2012,
      type: 'SPORT_MANUAL',
      coolingType: 'AIR_COOLED',
      tankCapacity: 13.0,
      initialOdometer: 42000,
      initialOilChange: {
        odometer: 42000,
        servicedAt: '2026-12-01',
        oilBaseType: 'MINERAL', // interval 1500 km -> target 43500 km
      },
    });

    const resetResult = await env.odometerResetUseCase.recordReset(user.id, vehicle.id, {
      previousOdometer: 42000,
      newOdometer: 0,
      resetAt: '2026-12-10T04:00:00.000Z',
      notes: 'Ganti spidometer digital',
    });
    expect(resetResult.reset.offsetAdded).toBe(42000);
    expect(resetResult.vehicle.currentOdometer).toBe(0);
    expect(resetResult.vehicle.odometerOffset).toBe(42000);
    expect(resetResult.vehicle.effectiveCurrentOdo).toBe(42000);

    // Sisa jarak Oli Mesin harus tetap 1500 km
    const itemsAfterReset = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id);
    const oilAfterReset = itemsAfterReset.find((i) => i.category === 'OIL')!;
    expect(oilAfterReset.kmRemaining).toBe(1500);

    // Log BBM pasca-reset pada spido baru 150 km -> effectiveOdometer = 42150 km
    const postResetFuel = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 150,
      liters: 4.0,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      loggedAt: '2026-12-12T08:00:00.000Z',
      confirmWarnings: false,
    });
    expect(postResetFuel.fuelLog.effectiveOdometer).toBe(42150);

    const itemsAfterRide = await env.maintenanceUseCase.listMaintenanceItems(user.id, vehicle.id);
    expect(itemsAfterRide.find((i) => i.category === 'OIL')?.kmRemaining).toBe(1350);

    // Log backdated pra-reset (5 Des < 10 Des) pada spido lama 41800 km -> effectiveOdometer tetap 41800 km
    const preResetFuel = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 41800,
      liters: 3.0,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      loggedAt: '2026-12-05T08:00:00.000Z',
      confirmWarnings: false,
    });
    expect(preResetFuel.fuelLog.effectiveOdometer).toBe(41800);
  });
});
