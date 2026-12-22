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
import { MaintenanceEvaluator } from '../../domain/services/maintenance-evaluator.js';
import { VehicleSeeder } from '../../domain/services/vehicle-seeder.js';
import { Argon2idHasher } from '../../infrastructure/security/argon2-hasher.js';
import { JwtTokenService, NodeCryptoService } from '../../infrastructure/security/jwt-token.service.js';
import { UuidV7Generator } from '../../infrastructure/security/uuid-v7.generator.js';
import { AuthUseCase } from '../auth/auth.usecase.js';
import { ProfileUseCase } from '../profile/profile.usecase.js';
import { VehicleUseCase } from '../vehicles/vehicle.usecase.js';

class FakeClock implements IClock {
  constructor(private current: Date = new Date('2026-12-16T05:00:00.000Z')) {}
  now(): Date {
    return new Date(this.current.getTime());
  }
  advanceMinutes(mins: number): void {
    this.current = new Date(this.current.getTime() + mins * 60_000);
  }
}

function createInMemoryUnitOfWork(): {
  uow: IUnitOfWork;
  store: {
    users: Map<string, UserRecord>;
    refreshTokens: Map<string, RefreshTokenRecord>;
    linkTokens: Map<string, TelegramLinkTokenRecord>;
    vehicles: Map<string, VehicleRecord>;
    items: Map<string, MaintenanceItemRecord>;
    maintLogs: Map<string, MaintenanceLogRecord>;
    tgSessions: Map<number, TelegramSessionRecord>;
  };
} {
  const store = {
    users: new Map<string, UserRecord>(),
    refreshTokens: new Map<string, RefreshTokenRecord>(),
    linkTokens: new Map<string, TelegramLinkTokenRecord>(),
    vehicles: new Map<string, VehicleRecord>(),
    items: new Map<string, MaintenanceItemRecord>(),
    maintLogs: new Map<string, MaintenanceLogRecord>(),
    tgSessions: new Map<number, TelegramSessionRecord>(),
  };

  const repos: TransactionalRepositories = {
    users: {
      async findById(id) {
        return store.users.get(id) ?? null;
      },
      async findByEmail(email) {
        const target = email.toLowerCase();
        return [...store.users.values()].find((u) => u.email.toLowerCase() === target) ?? null;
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
        const cur = store.users.get(id)!;
        const next = { ...cur, ...patch };
        store.users.set(id, next);
        return next;
      },
    },
    refreshTokens: {
      async create(token) {
        store.refreshTokens.set(token.id, token);
        return token;
      },
      async findByTokenHash(tokenHash) {
        return [...store.refreshTokens.values()].find((t) => t.tokenHash === tokenHash) ?? null;
      },
      async revokeById(id, revokedAt) {
        const cur = store.refreshTokens.get(id);
        if (cur && cur.revokedAt === null) {
          store.refreshTokens.set(id, { ...cur, revokedAt });
        }
      },
      async revokeAllForUser(userId, revokedAt) {
        for (const [id, tok] of store.refreshTokens.entries()) {
          if (tok.userId === userId && tok.revokedAt === null) {
            store.refreshTokens.set(id, { ...tok, revokedAt });
          }
        }
      },
    },
    telegramLinkTokens: {
      async invalidatePendingForUser(userId, usedAt) {
        for (const [id, tok] of store.linkTokens.entries()) {
          if (tok.userId === userId && tok.usedAt === null) {
            store.linkTokens.set(id, { ...tok, usedAt });
          }
        }
      },
      async create(token) {
        store.linkTokens.set(token.id, token);
        return token;
      },
      async findValidByTokenHash(tokenHash, now) {
        return (
          [...store.linkTokens.values()].find(
            (t) => t.tokenHash === tokenHash && t.usedAt === null && t.expiresAt > now,
          ) ?? null
        );
      },
      async findValidByShortCodeHash(shortCodeHash, now) {
        return (
          [...store.linkTokens.values()].find(
            (t) => t.shortCodeHash === shortCodeHash && t.usedAt === null && t.expiresAt > now,
          ) ?? null
        );
      },
      async markUsed(id, usedAt) {
        const cur = store.linkTokens.get(id);
        if (cur) store.linkTokens.set(id, { ...cur, usedAt });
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
      async findFirstActiveByUserExcluding(userId, excludeVehicleId) {
        return (
          [...store.vehicles.values()].find(
            (v) => v.userId === userId && !v.isArchived && v.id !== excludeVehicleId,
          ) ?? null
        );
      },
      async create(vehicle) {
        store.vehicles.set(vehicle.id, vehicle);
        return vehicle;
      },
      async update(id, patch) {
        const cur = store.vehicles.get(id)!;
        const next = { ...cur, ...patch };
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
      async create(reset) {
        return reset;
      },
    },
    fuelLogs: {
      async findById() {
        return null;
      },
      async findAllOrderedChronologically(): Promise<FuelLogRecord[]> {
        return [];
      },
      async findPaginatedByVehicle() {
        return { items: [], total: 0 };
      },
      async getMaxEffectiveOdometer() {
        return null;
      },
      async create(log) {
        return log;
      },
      async update(_id, _patch) {
        throw new Error('Not implemented');
      },
      async updateMany() {},
      async delete() {},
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
        const cur = store.items.get(id)!;
        const next = { ...cur, ...patch };
        store.items.set(id, next);
        return next;
      },
      async findLogById() {
        return null;
      },
      async findLogsByItem(itemId) {
        return [...store.maintLogs.values()].filter((l) => l.maintenanceItemId === itemId);
      },
      async findLogsByVehicle(vehicleId) {
        return [...store.maintLogs.values()].filter((l) => l.vehicleId === vehicleId);
      },
      async findPaginatedLogsByVehicle() {
        return { items: [], total: 0 };
      },
      async findLatestLogByItem(itemId) {
        return [...store.maintLogs.values()].find((l) => l.maintenanceItemId === itemId) ?? null;
      },
      async getMaxEffectiveOdometer() {
        return null;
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
      async updateLog() {
        throw new Error('Not implemented');
      },
      async deleteLog() {},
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

  return {
    uow: {
      async runInTransaction(work) {
        return work(repos);
      },
    },
    store,
  };
}

describe('M1.3 AuthUseCase, ProfileUseCase & VehicleUseCase', () => {
  it('AuthUseCase: register, login, refresh rotation & token reuse detection', async () => {
    const { uow, store } = createInMemoryUnitOfWork();
    const clock = new FakeClock();
    const hasher = new Argon2idHasher();
    const tokenService = new JwtTokenService('super-secret-jwt-key-at-least-32-chars', 900);
    const crypto = new NodeCryptoService();
    const idGen = new UuidV7Generator();

    const closedAuth = new AuthUseCase({
      uow,
      hasher,
      tokenService,
      crypto,
      idGen,
      clock,
      registrationEnabled: false,
      refreshTokenTtlDays: 30,
    });

    await expect(
      closedAuth.register({
        name: 'Hanif',
        email: 'hanif@example.com',
        password: 'StrongPassword123!',
        timezone: 'Asia/Jakarta',
      }),
    ).rejects.toMatchObject({ code: 'REGISTRATION_DISABLED', statusCode: 403 });

    const auth = new AuthUseCase({
      uow,
      hasher,
      tokenService,
      crypto,
      idGen,
      clock,
      registrationEnabled: true,
      refreshTokenTtlDays: 30,
    });

    const reg = await auth.register({
      name: 'Hanif',
      email: 'Hanif@Example.com',
      password: 'StrongPassword123!',
      timezone: 'Asia/Jakarta',
    });
    expect(reg.user.email).toBe('hanif@example.com');

    await expect(
      auth.register({
        name: 'Hanif 2',
        email: 'hanif@example.com',
        password: 'StrongPassword123!',
        timezone: 'Asia/Jakarta',
      }),
    ).rejects.toMatchObject({ code: 'EMAIL_ALREADY_EXISTS', statusCode: 409 });

    const loggedIn = await auth.login({
      email: 'hanif@example.com',
      password: 'StrongPassword123!',
    });
    expect(loggedIn.accessToken).toBeTruthy();

    const rotated = await auth.refresh(loggedIn.refreshTokenRaw);
    expect(rotated.refreshTokenRaw).not.toBe(loggedIn.refreshTokenRaw);

    // Token reuse detection: memakai token lama yang sudah dirotasi mencabut seluruh token user
    await expect(auth.refresh(loggedIn.refreshTokenRaw)).rejects.toMatchObject({
      code: 'AUTH_REFRESH_INVALID',
      statusCode: 401,
    });
    const allTokens = [...store.refreshTokens.values()];
    expect(allTokens.every((t) => t.revokedAt !== null)).toBe(true);
  });

  it('ProfileUseCase: generate Telegram link token (invalidate lama) & unlink', async () => {
    const { uow, store } = createInMemoryUnitOfWork();
    const clock = new FakeClock();
    const crypto = new NodeCryptoService();
    const idGen = new UuidV7Generator();

    const auth = new AuthUseCase({
      uow,
      hasher: new Argon2idHasher(),
      tokenService: new JwtTokenService('super-secret-jwt-key-at-least-32-chars', 900),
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

    const { user } = await auth.register({
      name: 'Hanif',
      email: 'hanif@example.com',
      password: 'StrongPassword123!',
      timezone: 'Asia/Jakarta',
    });

    const link1 = await profileUseCase.createTelegramLinkToken(user.id);
    expect(link1.deepLinkUrl).toMatch(/^https:\/\/t\.me\/JejakOdoBot\?start=[a-f0-9]{48}$/);
    expect(link1.shortCode).toMatch(/^JO-[A-Z0-9]{6}$/);

    clock.advanceMinutes(1);
    await profileUseCase.createTelegramLinkToken(user.id);
    const pendingTokens = [...store.linkTokens.values()].filter((t) => t.usedAt === null);
    expect(pendingTokens).toHaveLength(1);

    // Simulasi akun tertaut & ada sesi
    const existingUser = store.users.get(user.id)!;
    store.users.set(user.id, {
      ...existingUser,
      telegramChatId: 9876543210,
      telegramUsername: 'hanif_rider',
    });
    store.tgSessions.set(9876543210, {
      telegramChatId: 9876543210,
      userId: user.id,
      flowType: 'BENSIN',
      step: 'ODO',
      payloadJson: {},
      expiresAt: new Date('2026-12-16T06:00:00.000Z'),
      updatedAt: clock.now(),
    });

    const tgStatus = await profileUseCase.getTelegramStatus(user.id);
    expect(tgStatus.linked).toBe(true);
    expect(tgStatus.telegramChatIdMasked).toBe('******3210');

    await profileUseCase.unlinkTelegram(user.id);
    expect((await profileUseCase.getTelegramStatus(user.id)).linked).toBe(false);
    expect(store.tgSessions.size).toBe(0);
  });

  it('VehicleUseCase: onboarding + initialOilChange, isolasi user, archive fallback & delete fallback', async () => {
    const { uow, store } = createInMemoryUnitOfWork();
    const clock = new FakeClock();
    const idGen = new UuidV7Generator();
    const crypto = new NodeCryptoService();
    const auth = new AuthUseCase({
      uow,
      hasher: new Argon2idHasher(),
      tokenService: new JwtTokenService('super-secret-jwt-key-at-least-32-chars', 900),
      crypto,
      idGen,
      clock,
      registrationEnabled: true,
      refreshTokenTtlDays: 30,
    });
    const vehicleUseCase = new VehicleUseCase({
      uow,
      seeder: new VehicleSeeder(),
      evaluator: new MaintenanceEvaluator(),
      idGen,
      clock,
    });

    const { user: userA } = await auth.register({
      name: 'User A',
      email: 'a@example.com',
      password: 'StrongPassword123!',
      timezone: 'Asia/Jakarta',
    });
    const { user: userB } = await auth.register({
      name: 'User B',
      email: 'b@example.com',
      password: 'StrongPassword123!',
      timezone: 'Asia/Jakarta',
    });

    const v1 = await vehicleUseCase.createVehicle(userA.id, {
      name: 'Vixion Harian',
      brand: 'Yamaha',
      model: 'Vixion R',
      year: 2018,
      type: 'SPORT_MANUAL',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 11,
      initialOdometer: 20000,
      initialOilChange: {
        odometer: 19500,
        servicedAt: '2026-11-15',
        oilBaseType: 'FULL_SYNTHETIC',
        brandOrSpec: 'Yamalube 10W-40',
      },
    });

    expect(v1.vehicle.isDefault).toBe(true);
    expect(v1.seededItemsCount).toBeGreaterThanOrEqual(11);
    expect(store.maintLogs.size).toBe(1);

    const v2 = await vehicleUseCase.createVehicle(userA.id, {
      name: 'Vario Istri',
      brand: 'Honda',
      model: 'Vario 160',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 5.5,
      initialOdometer: 3000,
    });
    expect(v2.vehicle.isDefault).toBe(false);

    // User B tidak boleh melihat motor User A
    await expect(vehicleUseCase.getVehicle(userB.id, v1.vehicle.id)).rejects.toMatchObject({
      code: 'VEHICLE_NOT_FOUND',
      statusCode: 404,
    });

    // Archive v1 (motor default) -> default otomatis pindah ke v2
    await vehicleUseCase.archiveVehicle(userA.id, v1.vehicle.id, true);
    expect(store.users.get(userA.id)?.defaultVehicleId).toBe(v2.vehicle.id);

    // Tolak setDefault pada motor terarsip
    await expect(vehicleUseCase.setDefaultVehicle(userA.id, v1.vehicle.id)).rejects.toMatchObject({
      code: 'CANNOT_SET_ARCHIVED_DEFAULT',
      statusCode: 422,
    });

    // Delete v2 (sisa motor aktif terakhir) -> default menjadi null
    await vehicleUseCase.deleteVehicle(userA.id, v2.vehicle.id);
    expect(store.users.get(userA.id)?.defaultVehicleId).toBeNull();
  });
});
