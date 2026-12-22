import { describe, expect, it } from 'vitest';
import type { FuelLogRecord } from '../../domain/entities/fuel-log.entity.js';
import type {
  MaintenanceItemRecord,
  MaintenanceLogRecord,
  ServiceSessionRecord,
} from '../../domain/entities/maintenance.entity.js';
import type { UserRecord } from '../../domain/entities/user.entity.js';
import type { OdometerResetRecord, VehicleRecord } from '../../domain/entities/vehicle.entity.js';
import type { AlertPayload, INotificationChannel } from '../../domain/ports/notification.port.js';
import type {
  CleanupSummary,
  ICleanupRepository,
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
import { OdometerTracker } from '../../domain/services/odometer-tracker.js';
import { VehicleSeeder } from '../../domain/services/vehicle-seeder.js';
import { InMemoryDomainEventBus } from '../../infrastructure/events/in-memory-event-bus.js';
import { UuidV7Generator } from '../../infrastructure/security/uuid-v7.generator.js';
import { CleanupUseCase } from '../cron/cleanup.usecase.js';
import {
  ProactiveReminderUseCase,
  getLocalHourInTimezone,
  shouldSendAlert,
} from '../cron/proactive-reminder.usecase.js';
import { MaintenanceUseCase } from '../maintenance/maintenance.usecase.js';

class MutableClock implements IClock {
  constructor(private current: Date) {}
  now(): Date {
    return new Date(this.current.getTime());
  }
  set(iso: string): void {
    this.current = new Date(iso);
  }
  advanceDays(days: number): void {
    this.current = new Date(this.current.getTime() + days * 86_400_000);
  }
}

function createCronTestEnv(initialIso: string) {
  const clock = new MutableClock(new Date(initialIso));
  const idGen = new UuidV7Generator();

  const store = {
    users: new Map<string, UserRecord>(),
    vehicles: new Map<string, VehicleRecord>(),
    items: new Map<string, MaintenanceItemRecord>(),
    maintLogs: new Map<string, MaintenanceLogRecord>(),
    sessions: new Map<string, ServiceSessionRecord>(),
    notifications: [] as NotificationLogRecord[],
    sentPayloads: [] as Array<{ userId: string; payload: AlertPayload }>,
    failingUserIds: new Set<string>(),
  };

  const repos: TransactionalRepositories = {
    users: {
      async findById(id) {
        return store.users.get(id) ?? null;
      },
      async findByEmail(email) {
        return [...store.users.values()].find((u) => u.email === email) ?? null;
      },
      async findByTelegramChatId(chatId) {
        return [...store.users.values()].find((u) => u.telegramChatId === chatId) ?? null;
      },
      async findAllWithTelegramLinked() {
        return [...store.users.values()].filter((u) => u.telegramChatId !== null);
      },
      async create(u) {
        store.users.set(u.id, u);
        return u;
      },
      async update(id, patch) {
        const next = { ...store.users.get(id)!, ...patch };
        store.users.set(id, next);
        return next;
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
        return v
          ? {
              initialOdometer: v.initialOdometer,
              currentOdometer: v.currentOdometer,
              odometerOffset: v.odometerOffset,
              effectiveCurrentOdo: v.currentOdometer + v.odometerOffset,
            }
          : null;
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
      async findById(): Promise<FuelLogRecord | null> {
        return null;
      },
      async findAllOrderedChronologically() {
        return [];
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
        return [...store.maintLogs.values()].filter((l) => l.maintenanceItemId === itemId);
      },
      async findLogsByVehicle(vehicleId) {
        return [...store.maintLogs.values()].filter((l) => l.vehicleId === vehicleId);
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
        return [...store.sessions.values()];
      },
      async createSession(s) {
        store.sessions.set(s.id, s);
        return s;
      },
      async createLog(l) {
        store.maintLogs.set(l.id, l);
        return l;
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
      async create(log) {
        store.notifications.push(log);
        return log;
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

  const channel: INotificationChannel = {
    channelName: 'TELEGRAM',
    canDeliverTo(user) {
      return user.telegramChatId !== null;
    },
    async send(user, payload) {
      if (store.failingUserIds.has(user.id)) {
        throw new Error('Telegram API 403 blocked by user');
      }
      store.sentPayloads.push({ userId: user.id, payload });
    },
  };

  const evaluator = new MaintenanceEvaluator();
  const seeder = new VehicleSeeder();
  const odometerTracker = new OdometerTracker();
  const eventBus = new InMemoryDomainEventBus();

  const proactiveReminderUseCase = new ProactiveReminderUseCase({
    uow,
    evaluator,
    channel,
    idGen,
    clock,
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

  function seedUserAndItem(params: {
    userId: string;
    chatId: number;
    timezone: string;
    reminderHour: number;
    currentOdo: number;
    nextDueOdo: number;
    nextDueDate: string;
    intervalKm?: number;
  }) {
    const now = clock.now();
    const user: UserRecord = {
      id: params.userId,
      name: `User ${params.userId}`,
      email: `${params.userId}@example.com`,
      passwordHash: 'hash',
      telegramChatId: params.chatId,
      telegramUsername: null,
      defaultVehicleId: `${params.userId}-veh`,
      timezone: params.timezone,
      currency: 'IDR',
      distanceUnit: 'km',
      reminderHour: params.reminderHour,
      anomalyMinKmpl: 8,
      anomalyMaxKmpl: 95,
      createdAt: now,
      updatedAt: now,
    };
    const vehicle: VehicleRecord = {
      id: `${params.userId}-veh`,
      userId: params.userId,
      name: 'Vario 160',
      brand: 'Honda',
      model: 'Vario 160',
      year: 2024,
      plateNumber: null,
      type: 'MATIC',
      coolingType: 'LIQUID_COOLED',
      tankCapacity: 5.5,
      initialOdometer: 20000,
      currentOdometer: params.currentOdo,
      odometerOffset: 0,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    const item: MaintenanceItemRecord = {
      id: `${params.userId}-oil`,
      vehicleId: vehicle.id,
      name: 'Oli Mesin',
      category: 'OIL',
      actionType: 'REPLACE',
      currentOilBaseType: 'SEMI_SYNTHETIC',
      intervalKm: params.intervalKm ?? 2500,
      intervalMonths: 3,
      intervalOilCycles: null,
      oilCyclesSinceLast: 0,
      isCustomIntervalLocked: false,
      warningKmOverride: null,
      warningDaysOverride: null,
      lastServiceOdo: params.nextDueOdo - (params.intervalKm ?? 2500),
      lastServiceDate: '2026-10-01',
      nextDueOdo: params.nextDueOdo,
      nextDueDate: params.nextDueDate,
      lastNotifiedStatus: null,
      lastNotifiedAt: null,
      isCustom: false,
      isActive: true,
      snoozedUntil: null,
      createdAt: now,
      updatedAt: now,
    };
    store.users.set(user.id, user);
    store.vehicles.set(vehicle.id, vehicle);
    store.items.set(item.id, item);
    return { user, vehicle, item };
  }

  return {
    clock,
    store,
    proactiveReminderUseCase,
    maintenanceUseCase,
    seedUserAndItem,
  };
}

describe('ProactiveReminderUseCase & Snooze', () => {
  it('hanya memproses pengguna yang jam lokalnya sesuai reminderHour', async () => {
    // 2026-12-16 01:00 UTC = 08:00 WIB (Asia/Jakarta) & 09:00 WITA (Asia/Makassar)
    const env = createCronTestEnv('2026-12-16T01:00:00.000Z');

    expect(getLocalHourInTimezone(env.clock.now(), 'Asia/Jakarta')).toBe(8);
    expect(getLocalHourInTimezone(env.clock.now(), 'Asia/Makassar')).toBe(9);

    env.seedUserAndItem({
      userId: 'wib-user',
      chatId: 1001,
      timezone: 'Asia/Jakarta',
      reminderHour: 8,
      currentOdo: 22300,
      nextDueOdo: 22500,
      nextDueDate: '2027-02-01',
    });
    env.seedUserAndItem({
      userId: 'wita-user',
      chatId: 1002,
      timezone: 'Asia/Makassar',
      reminderHour: 8,
      currentOdo: 22300,
      nextDueOdo: 22500,
      nextDueDate: '2027-02-01',
    });

    const result = await env.proactiveReminderUseCase.run();
    expect(result).toEqual({
      processedUsers: 1,
      notificationsSent: 1,
      failedDeliveries: 0,
    });
    expect(env.store.sentPayloads[0]?.userId).toBe('wib-user');
    expect(env.store.sentPayloads[0]?.payload.items[0]?.status).toBe('WARNING');
  });

  it('mencegah duplikasi dalam status sama, mengirim ulang saat eskalasi & OVERDUE 7 hari', async () => {
    const env = createCronTestEnv('2026-12-16T01:00:00.000Z');
    const { vehicle, item } = env.seedUserAndItem({
      userId: 'u1',
      chatId: 2001,
      timezone: 'Asia/Jakarta',
      reminderHour: 8,
      currentOdo: 22300, // sisa 200 km -> WARNING (threshold 250 km)
      nextDueOdo: 22500,
      nextDueDate: '2027-03-01',
    });

    // Hari 1: WARNING terkirim
    const r1 = await env.proactiveReminderUseCase.run();
    expect(r1.notificationsSent).toBe(1);
    expect(env.store.notifications[0]?.statusSent).toBe('WARNING');

    // Hari 2: masih WARNING -> tidak boleh duplikat
    env.clock.advanceDays(1);
    const r2 = await env.proactiveReminderUseCase.run();
    expect(r2.notificationsSent).toBe(0);

    // Eskalasi ke DUE (sisa 0 km)
    env.store.vehicles.set(vehicle.id, { ...vehicle, currentOdometer: 22500 });
    env.clock.advanceDays(1);
    const r3 = await env.proactiveReminderUseCase.run();
    expect(r3.notificationsSent).toBe(1);
    expect(env.store.items.get(item.id)?.lastNotifiedStatus).toBe('DUE');

    // Eskalasi ke OVERDUE (lewat 200 km > grace 100 km)
    env.store.vehicles.set(vehicle.id, { ...vehicle, currentOdometer: 22700 });
    env.clock.advanceDays(1);
    const r4 = await env.proactiveReminderUseCase.run();
    expect(r4.notificationsSent).toBe(1);
    expect(env.store.items.get(item.id)?.lastNotifiedStatus).toBe('OVERDUE');

    // 6 hari setelah OVERDUE -> belum boleh kirim ulang
    env.clock.advanceDays(6);
    const r5 = await env.proactiveReminderUseCase.run();
    expect(r5.notificationsSent).toBe(0);

    // 7 hari setelah OVERDUE -> kirim ulang mingguan
    env.clock.advanceDays(1);
    const r6 = await env.proactiveReminderUseCase.run();
    expect(r6.notificationsSent).toBe(1);
    expect(shouldSendAlert('WARNING', 'DUE', env.clock.now(), env.clock.now())).toBe(false);
  });

  it('menghormati snooze 7 hari dan kembali aktif setelah unsnooze atau lewat 7 hari', async () => {
    const env = createCronTestEnv('2026-12-16T01:00:00.000Z');
    const { user, vehicle, item } = env.seedUserAndItem({
      userId: 'u2',
      chatId: 3001,
      timezone: 'Asia/Jakarta',
      reminderHour: 8,
      currentOdo: 22700,
      nextDueOdo: 22500,
      nextDueDate: '2027-03-01',
    });

    const snoozed = await env.maintenanceUseCase.snoozeMaintenanceItem(
      user.id,
      vehicle.id,
      item.id,
      7,
    );
    expect(snoozed.isSnoozed).toBe(true);
    expect(snoozed.snoozedUntil).not.toBeNull();

    // Hari 1 & 6: di-skip
    expect((await env.proactiveReminderUseCase.run()).notificationsSent).toBe(0);
    env.clock.advanceDays(6);
    expect((await env.proactiveReminderUseCase.run()).notificationsSent).toBe(0);

    // Hari 7: snooze berakhir -> terkirim
    env.clock.advanceDays(1);
    expect((await env.proactiveReminderUseCase.run()).notificationsSent).toBe(1);

    // Snooze lagi lalu unsnooze (days = 0)
    await env.maintenanceUseCase.snoozeMaintenanceItem(user.id, vehicle.id, item.id, 7);
    const unsnoozed = await env.maintenanceUseCase.snoozeMaintenanceItem(
      user.id,
      vehicle.id,
      item.id,
      0,
    );
    expect(unsnoozed.isSnoozed).toBe(false);
    expect(unsnoozed.snoozedUntil).toBeNull();
  });

  it('mengisolasi error pengiriman pada satu user tanpa menghentikan user lain', async () => {
    const env = createCronTestEnv('2026-12-16T01:00:00.000Z');
    env.seedUserAndItem({
      userId: 'fail-user',
      chatId: 4001,
      timezone: 'Asia/Jakarta',
      reminderHour: 8,
      currentOdo: 22700,
      nextDueOdo: 22500,
      nextDueDate: '2027-03-01',
    });
    env.seedUserAndItem({
      userId: 'ok-user',
      chatId: 4002,
      timezone: 'Asia/Jakarta',
      reminderHour: 8,
      currentOdo: 22700,
      nextDueOdo: 22500,
      nextDueDate: '2027-03-01',
    });
    env.store.failingUserIds.add('fail-user');

    const res = await env.proactiveReminderUseCase.run();
    expect(res).toEqual({
      processedUsers: 2,
      notificationsSent: 1,
      failedDeliveries: 1,
    });
    // Item milik fail-user tidak ditandai terkirim
    expect(env.store.items.get('fail-user-oil')?.lastNotifiedStatus).toBeNull();
    expect(env.store.items.get('ok-user-oil')?.lastNotifiedStatus).toBe('OVERDUE');
  });
});

describe('CleanupUseCase', () => {
  it('meneruskan batas waktu 7 hari yang tepat dan mengembalikan ringkasan penghapusan', async () => {
    const clock = new MutableClock(new Date('2026-12-16T03:00:00.000Z'));
    type PurgeParams = Parameters<ICleanupRepository['purgeExpired']>[0];
    let capturedParams: PurgeParams | undefined;
    const expected: CleanupSummary = {
      deletedTokens: 4,
      deletedRefreshTokens: 2,
      deletedSessions: 3,
      deletedUpdates: 15,
      deletedRateLimits: 9,
    };

    const cleanupRepo: ICleanupRepository = {
      async purgeExpired(params) {
        capturedParams = params;
        return expected;
      },
    };

    const useCase = new CleanupUseCase({ cleanupRepo, clock });
    const result = await useCase.run();

    expect(result).toEqual(expected);
    expect(capturedParams).toBeDefined();
    expect(capturedParams!.now.toISOString()).toBe('2026-12-16T03:00:00.000Z');
    expect(capturedParams!.usedTokenCutoff.toISOString()).toBe('2026-12-09T03:00:00.000Z');
    expect(capturedParams!.processedUpdateCutoff.toISOString()).toBe('2026-12-09T03:00:00.000Z');
    expect(capturedParams!.refreshTokenCutoff.toISOString()).toBe('2026-12-09T03:00:00.000Z');
  });
});
