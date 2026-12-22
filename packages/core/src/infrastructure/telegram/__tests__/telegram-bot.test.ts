import { ERROR_CODES, OIL_BASE_TYPES } from '@jejakodo/shared';
import { describe, expect, it } from 'vitest';
import { AuthUseCase } from '../../../application/auth/auth.usecase.js';
import { ProfileUseCase } from '../../../application/profile/profile.usecase.js';
import { TelegramLinkUseCase } from '../../../application/telegram/telegram-link.usecase.js';
import { VehicleUseCase } from '../../../application/vehicles/vehicle.usecase.js';
import type { FuelLogRecord } from '../../../domain/entities/fuel-log.entity.js';
import type {
  MaintenanceItemRecord,
  MaintenanceLogRecord,
  ServiceSessionRecord,
} from '../../../domain/entities/maintenance.entity.js';
import type { UserRecord } from '../../../domain/entities/user.entity.js';
import type { VehicleRecord } from '../../../domain/entities/vehicle.entity.js';
import type {
  NotificationLogRecord,
  RefreshTokenRecord,
  TelegramLinkTokenRecord,
  TelegramSessionRecord,
} from '../../../domain/ports/repositories.port.js';
import type { IClock } from '../../../domain/ports/security.port.js';
import type {
  IUnitOfWork,
  TransactionalRepositories,
} from '../../../domain/ports/unit-of-work.port.js';
import { MaintenanceEvaluator } from '../../../domain/services/maintenance-evaluator.js';
import { VehicleSeeder } from '../../../domain/services/vehicle-seeder.js';
import { Argon2idHasher } from '../../security/argon2-hasher.js';
import { JwtTokenService, NodeCryptoService } from '../../security/jwt-token.service.js';
import { UuidV7Generator } from '../../security/uuid-v7.generator.js';
import {
  TelegramCommandParser,
  parseLiterToken,
  parseOdometerToken,
  parsePriceToken,
} from '../command-parser.js';
import {
  CALLBACK_DATA,
  formatHelpMessage,
  formatProactiveReminderKeyboard,
  formatProactiveReminderMessage,
  formatUnlinkedPrompt,
  formatWelcomeLinkedMessage,
  parseCallbackData,
} from '../formatters.js';

class MutableClock implements IClock {
  constructor(private current: Date = new Date('2026-12-16T05:00:00.000Z')) {}
  now(): Date {
    return new Date(this.current.getTime());
  }
  advanceMs(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

function createTelegramInMemoryEnv() {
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
      async findAllByUser(userId, includeArchived) {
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
      async create(v) {
        store.vehicles.set(v.id, v);
        return v;
      },
      async update(id, patch) {
        const next = { ...store.vehicles.get(id)!, ...patch };
        store.vehicles.set(id, next);
        return next;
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
      async updateCurrentOdometer(id, displayCurrentOdo) {
        const cur = store.vehicles.get(id);
        if (cur) store.vehicles.set(id, { ...cur, currentOdometer: displayCurrentOdo });
      },
      async delete(id) {
        store.vehicles.delete(id);
      },
    },
    odometerResets: {
      async findAllByVehicle() {
        return [];
      },
      async create(r) {
        return r;
      },
      async getMaxEffectiveOdometer() {
        return null;
      },
    },
    fuelLogs: {
      async findById(id) {
        return store.fuelLogs.get(id) ?? null;
      },
      async findAllOrderedChronologically(vehicleId) {
        return [...store.fuelLogs.values()]
          .filter((l) => l.vehicleId === vehicleId)
          .sort((a, b) => a.loggedAt.getTime() - b.loggedAt.getTime());
      },
      async findPaginatedByVehicle(vehicleId, query) {
        const filtered = [...store.fuelLogs.values()]
          .filter((l) => l.vehicleId === vehicleId)
          .sort((a, b) => b.loggedAt.getTime() - a.loggedAt.getTime());
        const offset = (query.page - 1) * query.limit;
        return {
          items: filtered.slice(offset, offset + query.limit),
          total: filtered.length,
        };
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
          if (cur) store.fuelLogs.set(u.id, { ...cur, ...u });
        }
      },
      async delete(id) {
        store.fuelLogs.delete(id);
      },
      async getMaxEffectiveOdometer() {
        return null;
      },
    },
    maintenanceItems: {
      async findItemById(id) {
        return store.items.get(id) ?? null;
      },
      async findItemsByVehicle(vehicleId, includeInactive) {
        return [...store.items.values()].filter(
          (i) => i.vehicleId === vehicleId && (includeInactive || i.isActive),
        );
      },
      async createItems(newItems) {
        for (const item of newItems) store.items.set(item.id, item);
        return [...newItems];
      },
      async updateItem(id, patch) {
        const next = { ...store.items.get(id)!, ...patch };
        store.items.set(id, next);
        return next;
      },
      async findLogsByItem(itemId) {
        return [...store.maintLogs.values()].filter((l) => l.maintenanceItemId === itemId);
      },
      async findLogsByVehicle(vehicleId) {
        return [...store.maintLogs.values()].filter((l) => l.vehicleId === vehicleId);
      },
      async findPaginatedLogsByVehicle(vehicleId, query) {
        const filtered = [...store.maintLogs.values()]
          .filter((l) => l.vehicleId === vehicleId)
          .sort((a, b) => b.servicedAt.getTime() - a.servicedAt.getTime());
        const offset = (query.page - 1) * query.limit;
        return {
          items: filtered.slice(offset, offset + query.limit),
          total: filtered.length,
        };
      },
      async findLatestLogByItem(itemId) {
        const logs = [...store.maintLogs.values()]
          .filter((l) => l.maintenanceItemId === itemId)
          .sort((a, b) => b.servicedAt.getTime() - a.servicedAt.getTime());
        return logs[0] ?? null;
      },
      async findLogById(id) {
        return store.maintLogs.get(id) ?? null;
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
      async findSessionsByVehicle() {
        return [];
      },
      async createSession(session: ServiceSessionRecord) {
        return session;
      },
      async getMaxEffectiveOdometer() {
        return null;
      },
    },
    notifications: {
      async create(log: NotificationLogRecord) {
        return log;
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
        for (const [chatId, session] of store.tgSessions.entries()) {
          if (session.userId === userId) store.tgSessions.delete(chatId);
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
  const seeder = new VehicleSeeder();
  const evaluator = new MaintenanceEvaluator();

  const authUseCase = new AuthUseCase({
    uow,
    hasher: new Argon2idHasher(),
    tokenService: new JwtTokenService('test-access-secret-minimum-32-chars', 900),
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

  const vehicleUseCase = new VehicleUseCase({
    uow,
    seeder,
    evaluator,
    idGen,
    clock,
  });

  const telegramLinkUseCase = new TelegramLinkUseCase({
    uow,
    crypto,
    clock,
  });

  return {
    store,
    clock,
    idGen,
    authUseCase,
    profileUseCase,
    vehicleUseCase,
    telegramLinkUseCase,
  };
}

describe('UT-09: TelegramCommandParser', () => {
  const parser = new TelegramCommandParser();

  it('mem-parse berbagai format token odometer, liter, dan harga', () => {
    expect(parseOdometerToken('25400')).toBe(25400);
    expect(parseOdometerToken('25.400')).toBe(25400);
    expect(parseOdometerToken('25.4')).toBeNull();
    expect(parseOdometerToken('-100')).toBeNull();

    expect(parseLiterToken('4.2')).toBe(4.2);
    expect(parseLiterToken('4,2')).toBe(4.2);
    expect(parseLiterToken('4.2L')).toBe(4.2);
    expect(parseLiterToken('0')).toBeNull();

    expect(parsePriceToken('55000')).toBe(55000);
    expect(parsePriceToken('55.000')).toBe(55000);
    expect(parsePriceToken('55k')).toBe(55000);
    expect(parsePriceToken('25.5k')).toBe(25500);
    expect(parsePriceToken('30rb')).toBe(30000);
    expect(parsePriceToken('rp55.000')).toBe(55000);
  });

  it('mem-parse semua variasi argumen /bensin sesuai spesifikasi UT-09', () => {
    const cmdBasic = parser.extractCommand('/bensin 25400 4.2');
    expect(cmdBasic?.command).toBe('bensin');
    expect(parser.parseBensinArgs(cmdBasic!.tokens)).toEqual({
      mode: 'DIRECT',
      odometer: 25400,
      liters: 4.2,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      totalCost: null,
    });

    const cmdIndo = parser.extractCommand('/bensin 25.400 4,2');
    expect(parser.parseBensinArgs(cmdIndo!.tokens)).toMatchObject({
      mode: 'DIRECT',
      odometer: 25400,
      liters: 4.2,
      isFull: true,
    });

    const cmdPartialCost = parser.extractCommand('/bensin 25400 4.2 partial 55000');
    expect(parser.parseBensinArgs(cmdPartialCost!.tokens)).toEqual({
      mode: 'DIRECT',
      odometer: 25400,
      liters: 4.2,
      isFull: false,
      isReserveMarker: false,
      missedPrevious: false,
      totalCost: 55000,
    });

    const cmdShorthandPrice = parser.extractCommand('/bensin 25400 4.2 55k');
    expect(parser.parseBensinArgs(cmdShorthandPrice!.tokens)).toEqual({
      mode: 'DIRECT',
      odometer: 25400,
      liters: 4.2,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      totalCost: 55000,
    });

    const cmdReserve = parser.extractCommand('/bensin 25400 4.2 e');
    expect(parser.parseBensinArgs(cmdReserve!.tokens)).toEqual({
      mode: 'DIRECT',
      odometer: 25400,
      liters: 4.2,
      isFull: false,
      isReserveMarker: true,
      missedPrevious: false,
      totalCost: null,
    });

    const cmdInteractive = parser.extractCommand('/bensin');
    expect(parser.parseBensinArgs(cmdInteractive!.tokens)).toEqual({ mode: 'INTERACTIVE' });

    const cmdBotMention = parser.extractCommand('/bensin@JejakOdoBot 25400 4.2 25.5k');
    expect(cmdBotMention?.command).toBe('bensin');
    expect(parser.parseBensinArgs(cmdBotMention!.tokens)).toMatchObject({
      mode: 'DIRECT',
      odometer: 25400,
      liters: 4.2,
      totalCost: 25500,
    });

    const cmdInvalid = parser.extractCommand('/bensin abc xyz');
    expect(parser.parseBensinArgs(cmdInvalid!.tokens).mode).toBe('ERROR');
  });
});

describe('UT-10: Telegram Webhook Idempotency, Linking, Sessions & Callback Bounds', () => {
  it('mencegah pemrosesan ganda pada update_id webhook yang sama (UT-10)', async () => {
    const env = createTelegramInMemoryEnv();

    const firstAttempt = await env.telegramLinkUseCase.tryClaimUpdate(987654321);
    const retryAttempt = await env.telegramLinkUseCase.tryClaimUpdate(987654321);
    const otherUpdate = await env.telegramLinkUseCase.tryClaimUpdate(987654322);

    expect(firstAttempt).toBe(true);
    expect(retryAttempt).toBe(false);
    expect(otherUpdate).toBe(true);
  });

  it('menghubungkan akun via shortCode, menolak pakai ulang, menolak token expired, dan mendeteksi konflik chatId', async () => {
    const env = createTelegramInMemoryEnv();

    const reg1 = await env.authUseCase.register({
      name: 'Budi',
      email: 'budi@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const reg2 = await env.authUseCase.register({
      name: 'Sari',
      email: 'sari@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });

    await env.vehicleUseCase.createVehicle(reg1.user.id, {
      name: 'Vario Harian',
      brand: 'Honda',
      model: 'Vario 160',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 5.5,
      initialOdometer: 10000,
    });

    const token1 = await env.profileUseCase.createTelegramLinkToken(reg1.user.id);
    const linked = await env.telegramLinkUseCase.linkAccountByShortCode(
      token1.shortCode.toLowerCase(),
      11223344,
      'budi_rider',
    );
    expect(linked.user.id).toBe(reg1.user.id);
    expect(linked.activeVehicle?.name).toBe('Vario Harian');

    // Single-use: pemakaian ulang shortCode harus gagal INVALID_LINK_TOKEN
    await expect(
      env.telegramLinkUseCase.linkAccountByShortCode(token1.shortCode, 11223344, 'budi_rider'),
    ).rejects.toMatchObject({ code: ERROR_CODES.INVALID_LINK_TOKEN });

    // Token expired (> 10 menit)
    const token2 = await env.profileUseCase.createTelegramLinkToken(reg2.user.id);
    env.clock.advanceMs(11 * 60_000);
    await expect(
      env.telegramLinkUseCase.linkAccountByShortCode(token2.shortCode, 99887766, 'sari'),
    ).rejects.toMatchObject({ code: ERROR_CODES.INVALID_LINK_TOKEN });

    // Konflik chatId sudah terhubung ke akun lain
    const token2Fresh = await env.profileUseCase.createTelegramLinkToken(reg2.user.id);
    await expect(
      env.telegramLinkUseCase.linkAccountByShortCode(token2Fresh.shortCode, 11223344, 'budi_rider'),
    ).rejects.toMatchObject({ code: ERROR_CODES.TELEGRAM_ALREADY_LINKED });
  });

  it('mengelola TTL 15 menit sesi percakapan Telegram', async () => {
    const env = createTelegramInMemoryEnv();
    const userId = env.idGen.generateUuidV7();

    await env.telegramLinkUseCase.saveSession(777001, userId, 'BENSIN', 'WAIT_LITERS', {
      vehicleId: env.idGen.generateUuidV7(),
      odometer: 25400,
    });

    const active = await env.telegramLinkUseCase.getValidSession(777001);
    expect(active.status).toBe('VALID');

    env.clock.advanceMs(16 * 60_000);
    const expired = await env.telegramLinkUseCase.getValidSession(777001);
    expect(expired.status).toBe('EXPIRED');

    const afterCleanup = await env.telegramLinkUseCase.getValidSession(777001);
    expect(afterCleanup.status).toBe('NONE');
  });

  it('memilih catatan terakhir yang tepat untuk /undo (BBM vs Servis) berdasarkan createdAt', async () => {
    const env = createTelegramInMemoryEnv();
    const reg = await env.authUseCase.register({
      name: 'Rafi',
      email: 'rafi@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const created = await env.vehicleUseCase.createVehicle(reg.user.id, {
      name: 'Beat Harian',
      brand: 'Honda',
      model: 'Beat',
      year: 2023,
      type: 'MATIC',
      coolingType: 'AIR_COOLED',
      tankCapacity: 4.2,
      initialOdometer: 5000,
    });

    const t1 = new Date('2026-12-16T01:00:00.000Z');
    const t2 = new Date('2026-12-16T02:00:00.000Z');
    const fuelId = env.idGen.generateUuidV7();
    const maintId = env.idGen.generateUuidV7();
    const oilItem = [...env.store.items.values()].find((i) => i.category === 'OIL')!;

    env.store.fuelLogs.set(fuelId, {
      id: fuelId,
      vehicleId: created.vehicle.id,
      odometer: 5100,
      effectiveOdometer: 5100,
      liters: 3.1,
      totalCost: 31000,
      pricePerLiter: 10000,
      fuelType: null,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      calculationStatus: 'BASELINE',
      kmPerLiter: null,
      costPerKm: null,
      resolvedByLogId: null,
      source: 'TELEGRAM',
      notes: null,
      loggedAt: t1,
      createdAt: t1,
      updatedAt: t1,
    });

    env.store.maintLogs.set(maintId, {
      id: maintId,
      maintenanceItemId: oilItem.id,
      vehicleId: created.vehicle.id,
      serviceSessionId: null,
      odometer: 5150,
      effectiveOdometer: 5150,
      cost: 60000,
      oilBaseType: 'SEMI_SYNTHETIC',
      brandOrSpec: null,
      notes: null,
      source: 'TELEGRAM',
      servicedAt: t2,
      createdAt: t2,
      updatedAt: t2,
    });

    const latest = await env.telegramLinkUseCase.findLastUndoableLog(
      reg.user.id,
      created.vehicle.id,
    );
    expect(latest).toMatchObject({
      kind: 'MAINTENANCE',
      logId: maintId,
      odometer: 5150,
    });
  });

  it('memastikan seluruh callback_data inline keyboard strictly <= 64 bytes', () => {
    const sampleUuid = '019582f0-9c44-7000-8000-0123456789ab';
    const samples = [
      CALLBACK_DATA.fuelSetPartial(sampleUuid),
      CALLBACK_DATA.fuelSetFull(sampleUuid),
      CALLBACK_DATA.fuelSetMissed(sampleUuid),
      CALLBACK_DATA.fuelUndo(sampleUuid),
      CALLBACK_DATA.tankConfirm,
      CALLBACK_DATA.tankCancel,
      CALLBACK_DATA.fuelInteractiveFlag('full'),
      CALLBACK_DATA.fuelInteractiveFlag('partial'),
      CALLBACK_DATA.fuelInteractiveFlag('e'),
      CALLBACK_DATA.vehicleSelect(sampleUuid),
      CALLBACK_DATA.servisToggleItem(sampleUuid),
      CALLBACK_DATA.servisNext,
      CALLBACK_DATA.servisCancel,
      CALLBACK_DATA.undoConfirmFuel(sampleUuid),
      CALLBACK_DATA.undoConfirmMaint(sampleUuid),
      CALLBACK_DATA.undoCancel,
      CALLBACK_DATA.unlinkConfirm,
      CALLBACK_DATA.unlinkCancel,
      ...OIL_BASE_TYPES.map((t) => CALLBACK_DATA.oilBaseType(t)),
    ];

    for (const cb of samples) {
      expect(Buffer.byteLength(cb, 'utf8')).toBeLessThanOrEqual(64);
      expect(parseCallbackData(cb)).not.toBeNull();
    }
  });

  it('menyelesaikan kepemilikan log BBM lintas motor aktif dan menolak milik akun lain', async () => {
    const env = createTelegramInMemoryEnv();
    const owner = await env.authUseCase.register({
      name: 'Owner',
      email: 'owner-tg@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });
    const stranger = await env.authUseCase.register({
      name: 'Stranger',
      email: 'stranger-tg@jejakodo.test',
      password: 'Password123!',
      timezone: 'Asia/Jakarta',
    });

    const motorA = await env.vehicleUseCase.createVehicle(owner.user.id, {
      name: 'Motor A',
      brand: 'Honda',
      model: 'Vario',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 5.5,
      initialOdometer: 1000,
    });
    const motorB = await env.vehicleUseCase.createVehicle(owner.user.id, {
      name: 'Motor B',
      brand: 'Yamaha',
      model: 'NMAX',
      year: 2024,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 7.1,
      initialOdometer: 2000,
    });

    const fuelLogAId = env.idGen.generateUuidV7();
    const now = env.clock.now();
    env.store.fuelLogs.set(fuelLogAId, {
      id: fuelLogAId,
      vehicleId: motorA.vehicle.id,
      odometer: 1100,
      effectiveOdometer: 1100,
      liters: 3.0,
      totalCost: 30000,
      pricePerLiter: 10000,
      fuelType: null,
      isFull: true,
      isReserveMarker: false,
      missedPrevious: false,
      calculationStatus: 'BASELINE',
      kmPerLiter: null,
      costPerKm: null,
      resolvedByLogId: null,
      source: 'TELEGRAM',
      notes: null,
      loggedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    // User berpindah motor aktif ke Motor B, namun tombol inline log Motor A tetap resolve ke Motor A
    await env.vehicleUseCase.setDefaultVehicle(owner.user.id, motorB.vehicle.id);
    const resolved = await env.telegramLinkUseCase.resolveOwnedFuelLogVehicle(
      owner.user.id,
      fuelLogAId,
    );
    expect(resolved).toEqual({ vehicleId: motorA.vehicle.id, vehicleName: 'Motor A' });

    // Akun lain wajib ditolak (null)
    const denied = await env.telegramLinkUseCase.resolveOwnedFuelLogVehicle(
      stranger.user.id,
      fuelLogAId,
    );
    expect(denied).toBeNull();
  });

  it('tidak menggunakan HTML entity terlarang Telegram (&mdash;/&rarr;) dan menjaga jarak paragraf', () => {
    const unsupportedEntityPattern = /&(?!amp;|lt;|gt;|quot;)[a-zA-Z]+;/;

    const welcomeMsg = formatWelcomeLinkedMessage({
      name: 'Muhammad Hanif',
      activeVehicle: {
        id: '019582f0-9c44-7000-8000-0123456789ab',
        userId: '019582f0-9c44-7000-8000-0123456789ac',
        name: 'Malika',
        brand: 'Honda',
        model: 'Vario 160',
        year: 2024,
        plateNumber: null,
        type: 'MATIC',
        coolingType: 'LIQUID_COOLED',
        tankCapacity: 5.5,
        initialOdometer: 70000,
        currentOdometer: 70034,
        odometerOffset: 0,
        isArchived: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      activeVehicleCount: 1,
    });

    const samples = [welcomeMsg, formatHelpMessage(), formatUnlinkedPrompt()];
    for (const msg of samples) {
      expect(msg).not.toMatch(unsupportedEntityPattern);
    }

    expect(welcomeMsg).toContain('\n\n');
    expect(welcomeMsg).toContain('• /oli —');
    expect(welcomeMsg).not.toContain('&mdash;');
    expect(formatHelpMessage()).toContain('/servis');
  });

  it('memvalidasi callback mi:snz7 <= 64 byte & escaping HTML pada pengingat proaktif', () => {
    const itemId = '019582f0-9c44-7000-8000-0123456789ab';
    const rawCallback = CALLBACK_DATA.maintenanceSnooze7(itemId);
    expect(Buffer.byteLength(rawCallback, 'utf8')).toBeLessThanOrEqual(64);
    expect(parseCallbackData(rawCallback)).toEqual({
      type: 'MAINTENANCE_SNOOZE_7',
      itemId,
    });

    const msg = formatProactiveReminderMessage({
      userId: '019582f0-9c44-7000-8000-0123456789ac',
      vehicleId: '019582f0-9c44-7000-8000-0123456789ad',
      vehicleName: 'Vario <160> & Co',
      items: [
        {
          maintenanceItemId: itemId,
          itemName: 'Oli Mesin <Full>',
          status: 'OVERDUE',
          kmRemaining: -150,
          daysRemaining: -5,
          nextDueOdo: 27500,
          nextDueDate: '2026-12-10',
        },
      ],
    });

    const unsupportedEntityPattern = /&(?!amp;|lt;|gt;|quot;)[a-zA-Z]+;/;
    expect(msg).not.toMatch(unsupportedEntityPattern);
    expect(msg).toContain('Vario &lt;160&gt; &amp; Co');
    expect(msg).toContain('Oli Mesin &lt;Full&gt;');
    expect(msg).toContain('OVERDUE');

    const kb = formatProactiveReminderKeyboard({
      userId: '019582f0-9c44-7000-8000-0123456789ac',
      vehicleId: '019582f0-9c44-7000-8000-0123456789ad',
      vehicleName: 'Vario 160',
      items: [
        {
          maintenanceItemId: itemId,
          itemName: 'Oli Mesin',
          status: 'OVERDUE',
          kmRemaining: -150,
          daysRemaining: -5,
          nextDueOdo: 27500,
          nextDueDate: '2026-12-10',
        },
      ],
    });
    expect(kb.inline_keyboard.length).toBe(1);
    const btn = kb.inline_keyboard[0]![0] as { callback_data?: string };
    expect(btn.callback_data).toBe(rawCallback);
  });
});
