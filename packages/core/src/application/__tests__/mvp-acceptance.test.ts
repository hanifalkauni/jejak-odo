import { ERROR_CODES } from '@jejakodo/shared';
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
import { TelegramCommandParser } from '../../infrastructure/telegram/command-parser.js';
import { AuthUseCase } from '../auth/auth.usecase.js';
import { FuelLogUseCase } from '../fuel/fuel-log.usecase.js';
import { MaintenanceUseCase } from '../maintenance/maintenance.usecase.js';
import { ProfileUseCase } from '../profile/profile.usecase.js';
import { TelegramLinkUseCase } from '../telegram/telegram-link.usecase.js';
import { VehicleUseCase } from '../vehicles/vehicle.usecase.js';

class MutableClock implements IClock {
  constructor(private current: Date = new Date('2026-12-16T05:00:00.000Z')) {}
  now(): Date {
    return new Date(this.current.getTime());
  }
  advanceMs(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

function createAcceptanceEnv() {
  const store = {
    users: new Map<string, UserRecord>(),
    refreshTokens: new Map<string, RefreshTokenRecord>(),
    linkTokens: new Map<string, TelegramLinkTokenRecord>(),
    vehicles: new Map<string, VehicleRecord>(),
    fuelLogs: new Map<string, FuelLogRecord>(),
    items: new Map<string, MaintenanceItemRecord>(),
    maintLogs: new Map<string, MaintenanceLogRecord>(),
    tgSessions: new Map<number, TelegramSessionRecord>(),
    processedUpdates: new Set<number>(),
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
      async create(token) {
        store.linkTokens.set(token.id, token);
        return token;
      },
      async findValidByTokenHash(tokenHash, now) {
        return (
          [...store.linkTokens.values()].find(
            (t) =>
              t.tokenHash === tokenHash &&
              t.usedAt === null &&
              t.expiresAt.getTime() > now.getTime(),
          ) ?? null
        );
      },
      async findValidByShortCodeHash(shortCodeHash, now) {
        return (
          [...store.linkTokens.values()].find(
            (t) =>
              t.shortCodeHash === shortCodeHash &&
              t.usedAt === null &&
              t.expiresAt.getTime() > now.getTime(),
          ) ?? null
        );
      },
      async markUsed(id, usedAt) {
        const cur = store.linkTokens.get(id);
        if (cur) store.linkTokens.set(id, { ...cur, usedAt });
      },
      async invalidatePendingForUser(userId, usedAt) {
        for (const [id, token] of store.linkTokens.entries()) {
          if (token.userId === userId && token.usedAt === null) {
            store.linkTokens.set(id, { ...token, usedAt });
          }
        }
      },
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
      async findSessionsByVehicle() {
        return [];
      },
      async createSession(s: ServiceSessionRecord) {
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
      async hasProcessedUpdate(updateId) {
        return store.processedUpdates.has(updateId);
      },
      async markProcessedUpdate(updateId) {
        if (store.processedUpdates.has(updateId)) return false;
        store.processedUpdates.add(updateId);
        return true;
      },
      async getSession(chatId) {
        return store.tgSessions.get(chatId) ?? null;
      },
      async upsertSession(session) {
        store.tgSessions.set(session.telegramChatId, session);
      },
      async deleteSession(chatId) {
        store.tgSessions.delete(chatId);
      },
      async deleteSessionByUserId(userId) {
        for (const [chatId, s] of store.tgSessions.entries()) {
          if (s.userId === userId) store.tgSessions.delete(chatId);
        }
      },
    },
  };

  const uow: IUnitOfWork = {
    async runInTransaction(work) {
      return work(repos);
    },
  };

  const clock = new MutableClock();
  const idGen = new UuidV7Generator();
  const crypto = new NodeCryptoService();
  const eventBus = new InMemoryDomainEventBus();
  const seeder = new VehicleSeeder();
  const evaluator = new MaintenanceEvaluator();
  const odometerTracker = new OdometerTracker();
  const recalculator = new FuelChainRecalculator();

  const authUseCase = new AuthUseCase({
    uow,
    hasher: new Argon2idHasher(),
    tokenService: new JwtTokenService('mvp-acceptance-secret-minimum-32-chars', 900),
    crypto,
    idGen,
    clock,
    registrationEnabled: true,
    refreshTokenTtlDays: 30,
  });

  const profileUseCase = new ProfileUseCase({
    uow,
    crypto,
    idGen,
    clock,
    telegramBotUsername: 'JejakOdoBot',
  });

  const vehicleUseCase = new VehicleUseCase({ uow, seeder, evaluator, idGen, clock });
  const fuelLogUseCase = new FuelLogUseCase({
    uow,
    eventBus,
    recalculator,
    odometerTracker,
    evaluator,
    idGen,
    clock,
    enableReserveStrategy: false,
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
  const telegramLinkUseCase = new TelegramLinkUseCase({ uow, crypto, clock });

  return {
    clock,
    authUseCase,
    profileUseCase,
    vehicleUseCase,
    fuelLogUseCase,
    maintenanceUseCase,
    telegramLinkUseCase,
  };
}

describe('MVP Acceptance Criteria (PRD 9.2) End-to-End', () => {
  it('AC-1: Account Linking (token 10 menit, 1-to-1, single-use)', async () => {
    const env = createAcceptanceEnv();
    const { user } = await env.authUseCase.register({
      name: 'User AC1',
      email: 'ac1@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });

    const linkData = await env.profileUseCase.createTelegramLinkToken(user.id);
    const linked = await env.telegramLinkUseCase.linkAccountByShortCode(
      linkData.shortCode,
      555000111,
      'rider_ac1',
    );
    expect(linked.user.telegramChatId).toBe(555000111);

    const status = await env.profileUseCase.getTelegramStatus(user.id);
    expect(status.linked).toBe(true);
    expect(status.telegramUsername).toBe('rider_ac1');

    // Token yang sama tidak boleh bisa dipakai ulang
    await expect(
      env.telegramLinkUseCase.linkAccountByShortCode(linkData.shortCode, 555000111, 'rider_ac1'),
    ).rejects.toMatchObject({ code: ERROR_CODES.INVALID_LINK_TOKEN });
  });

  it('AC-2: Multi-Vehicle isolasi & perpindahan motor aktif', async () => {
    const env = createAcceptanceEnv();
    const { user } = await env.authUseCase.register({
      name: 'User AC2',
      email: 'ac2@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });

    const vixion = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Vixion',
      brand: 'Yamaha',
      model: 'Vixion R',
      year: 2022,
      type: 'SPORT_MANUAL',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 11,
      initialOdometer: 15000,
    });
    const vario = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Vario',
      brand: 'Honda',
      model: 'Vario 160',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 5.5,
      initialOdometer: 8000,
    });

    await env.vehicleUseCase.setDefaultVehicle(user.id, vario.vehicle.id);
    await env.fuelLogUseCase.recordFuelLog(
      user.id,
      vario.vehicle.id,
      {
        odometer: 8150,
        liters: 3.2,
        isFull: true,
        isReserveMarker: false,
        missedPrevious: false,
        confirmWarnings: false,
      },
      'TELEGRAM',
    );

    const refreshedVario = await env.vehicleUseCase.getVehicle(user.id, vario.vehicle.id);
    const refreshedVixion = await env.vehicleUseCase.getVehicle(user.id, vixion.vehicle.id);
    expect(refreshedVario.currentOdometer).toBe(8150);
    expect(refreshedVixion.currentOdometer).toBe(15000);
  });

  it('AC-3: Fuel Full-to-Full & Partial terakumulasi menjadi 46.67 km/L', async () => {
    const env = createAcceptanceEnv();
    const { user } = await env.authUseCase.register({
      name: 'User AC3',
      email: 'ac3@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Motor AC3',
      brand: 'Honda',
      model: 'PCX 160',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 8.1,
      initialOdometer: 20000,
    });

    const base = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 20000,
      liters: 4.0,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-01T08:00:00.000Z',
    });
    expect(base.fuelLog.calculationStatus).toBe('BASELINE');

    const p1 = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 20150,
      liters: 2.5,
      isFull: false,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-03T08:00:00.000Z',
    });
    expect(p1.fuelLog.calculationStatus).toBe('ACCUMULATING');

    const p2 = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 20280,
      liters: 2.0,
      isFull: false,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-05T08:00:00.000Z',
    });
    expect(p2.fuelLog.calculationStatus).toBe('ACCUMULATING');

    const finalFull = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 20420,
      liters: 4.5,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-07T08:00:00.000Z',
    });
    expect(finalFull.fuelLog.calculationStatus).toBe('CALCULATED');
    expect(finalFull.fuelLog.kmPerLiter).toBe(46.67);
  });

  it('AC-4: Missed Fill-up memutus rantai (VOID_CHAIN) & reset BASELINE', async () => {
    const env = createAcceptanceEnv();
    const { user } = await env.authUseCase.register({
      name: 'User AC4',
      email: 'ac4@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Motor AC4',
      brand: 'Yamaha',
      model: 'NMAX',
      year: 2023,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 7.1,
      initialOdometer: 10000,
    });

    await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10000,
      liters: 5.0,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-01T08:00:00.000Z',
    });

    const partial = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10150,
      liters: 2.0,
      isFull: false,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-02T08:00:00.000Z',
    });

    const resetFull = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10600,
      liters: 4.8,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: true,
      confirmWarnings: false,
      loggedAt: '2026-12-05T08:00:00.000Z',
    });

    expect(resetFull.fuelLog.calculationStatus).toBe('BASELINE');
    expect(resetFull.fuelLog.kmPerLiter).toBeNull();

    const list = await env.fuelLogUseCase.listFuelLogs(user.id, vehicle.id, {
      page: 1,
      limit: 10,
    });
    const updatedPartial = list.items.find((i) => i.id === partial.fuelLog.id);
    expect(updatedPartial?.calculationStatus).toBe('VOID_CHAIN');
  });

  it('AC-5: Backdated insert & edit merekalkulasi rantai kronologis dan odometer', async () => {
    const env = createAcceptanceEnv();
    const { user } = await env.authUseCase.register({
      name: 'User AC5',
      email: 'ac5@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Motor AC5',
      brand: 'Honda',
      model: 'Beat',
      year: 2023,
      type: 'MATIC',
      coolingType: 'AIR_COOLED',
      tankCapacity: 4.2,
      initialOdometer: 10000,
    });

    await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10000,
      liters: 3.0,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-01T08:00:00.000Z',
    });
    const log2 = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10200,
      liters: 4.0,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-05T08:00:00.000Z',
    });

    // Sisipkan backdated di tanggal 3 Des pada odo 10100 (2.0 L -> 50 km/L, log2 jadi 100/4 = 25 km/L)
    const backdated = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 10100,
      liters: 2.0,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
      loggedAt: '2026-12-03T08:00:00.000Z',
    });
    expect(backdated.fuelLog.kmPerLiter).toBe(50);

    // Edit liter log2 dari 4.0 menjadi 2.5 -> 100 / 2.5 = 40 km/L
    const edited = await env.fuelLogUseCase.updateFuelLog(user.id, vehicle.id, log2.fuelLog.id, {
      liters: 2.5,
      confirmWarnings: true,
    });
    expect(edited.fuelLog.kmPerLiter).toBe(40);
  });

  it('AC-6: Oil Dual-Trigger & Reactive Warning Alert saat catat BBM', async () => {
    const env = createAcceptanceEnv();
    const { user } = await env.authUseCase.register({
      name: 'User AC6',
      email: 'ac6@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Motor AC6',
      brand: 'Honda',
      model: 'CB150X',
      year: 2024,
      type: 'SPORT_MANUAL',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 12,
      initialOdometer: 22000,
      initialOilChange: {
        odometer: 22000,
        servicedAt: '2026-12-01',
        oilBaseType: 'FULL_SYNTHETIC',
      },
    });

    // Target Oli Mesin = 22000 + 3500 = 25500. Isi BBM pada 25300 -> sisa 200 km (<= 250 km WARNING)
    const fuelRes = await env.fuelLogUseCase.recordFuelLog(user.id, vehicle.id, {
      odometer: 25300,
      liters: 7.5,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      confirmWarnings: false,
    });

    const oilAlert = fuelRes.reactiveReminders.find((r) =>
      r.itemName.toLowerCase().includes('oli mesin'),
    );
    expect(oilAlert).toBeDefined();
    expect(oilAlert?.status).toBe('WARNING');
    expect(oilAlert?.kmRemaining).toBe(200);
  });

  it('AC-7: Telegram Quick Input (/bensin 25400 4,2 55k) & Undo', async () => {
    const env = createAcceptanceEnv();
    const parser = new TelegramCommandParser();
    const { user } = await env.authUseCase.register({
      name: 'User AC7',
      email: 'ac7@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const { vehicle } = await env.vehicleUseCase.createVehicle(user.id, {
      name: 'Motor AC7',
      brand: 'Yamaha',
      model: 'Aerox 155',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 5.5,
      initialOdometer: 25000,
    });

    const extracted = parser.extractCommand('/bensin 25400 4,2 55k');
    const parsed = parser.parseBensinArgs(extracted!.tokens);
    expect(parsed).toMatchObject({
      mode: 'DIRECT',
      odometer: 25400,
      liters: 4.2,
      isFull: true,
      totalCost: 55000,
    });

    if (parsed.mode !== 'DIRECT') throw new Error('Expected DIRECT');
    const recorded = await env.fuelLogUseCase.recordFuelLog(
      user.id,
      vehicle.id,
      {
        odometer: parsed.odometer,
        liters: parsed.liters,
        totalCost: parsed.totalCost,
        isFull: parsed.isFull,
        isReserveMarker: parsed.isReserveMarker,
        missedPrevious: parsed.missedPrevious,
        confirmWarnings: false,
      },
      'TELEGRAM',
    );
    expect(recorded.fuelLog.source).toBe('TELEGRAM');

    const undoable = await env.telegramLinkUseCase.findLastUndoableLog(user.id, vehicle.id);
    expect(undoable?.kind).toBe('FUEL');
    expect(undoable?.logId).toBe(recorded.fuelLog.id);

    const undone = await env.fuelLogUseCase.deleteFuelLog(user.id, vehicle.id, undoable!.logId);
    expect(undone.newCurrentOdometer).toBe(25000);
  });
});
