import type { Pool } from '@neondatabase/serverless';
import { sql } from 'drizzle-orm';
import { AnalyticsUseCase } from '../application/analytics/analytics.usecase.js';
import { AuthUseCase } from '../application/auth/auth.usecase.js';
import { CleanupUseCase } from '../application/cron/cleanup.usecase.js';
import { ProactiveReminderUseCase } from '../application/cron/proactive-reminder.usecase.js';
import { DashboardUseCase } from '../application/dashboard/dashboard.usecase.js';
import { FuelLogUseCase } from '../application/fuel/fuel-log.usecase.js';
import { MaintenanceUseCase } from '../application/maintenance/maintenance.usecase.js';
import { ProfileUseCase } from '../application/profile/profile.usecase.js';
import { TelegramLinkUseCase } from '../application/telegram/telegram-link.usecase.js';
import { OdometerResetUseCase } from '../application/vehicles/odometer-reset.usecase.js';
import { VehicleUseCase } from '../application/vehicles/vehicle.usecase.js';
import type { IDomainEventBus } from '../domain/events/domain-events.js';
import type { IRateLimiter } from '../domain/ports/rate-limiter.port.js';
import type { ITokenService } from '../domain/ports/security.port.js';
import type { IUnitOfWork } from '../domain/ports/unit-of-work.port.js';
import { FuelChainRecalculator } from '../domain/services/fuel-chain-recalculator.js';
import { MaintenanceEvaluator } from '../domain/services/maintenance-evaluator.js';
import { OdometerTracker } from '../domain/services/odometer-tracker.js';
import { VehicleSeeder } from '../domain/services/vehicle-seeder.js';
import { createDb, createNeonPool, type JejakOdoDb } from '../infrastructure/database/pg/client.js';
import { PgCleanupRepository } from '../infrastructure/database/pg/repositories/cleanup.repository.js';
import { PgUnitOfWork } from '../infrastructure/database/pg/unit-of-work.js';
import { InMemoryDomainEventBus } from '../infrastructure/events/in-memory-event-bus.js';
import { Argon2idHasher } from '../infrastructure/security/argon2-hasher.js';
import { JwtTokenService, NodeCryptoService } from '../infrastructure/security/jwt-token.service.js';
import { PostgresRateLimiter } from '../infrastructure/security/rate-limiter.js';
import { SystemClock } from '../infrastructure/security/system-clock.js';
import { UuidV7Generator } from '../infrastructure/security/uuid-v7.generator.js';
import { TelegramBotService } from '../infrastructure/telegram/bot-service.js';
import { TelegramNotificationChannel } from '../infrastructure/telegram/telegram-notifier.js';
import { parseEnv, type AppEnv } from './env.js';

export interface AppContainer {
  readonly env: AppEnv;
  readonly pool: Pool;
  readonly db: JejakOdoDb;
  readonly uow: IUnitOfWork;
  readonly eventBus: IDomainEventBus;
  readonly rateLimiter: IRateLimiter;
  readonly tokenService: ITokenService;
  readonly authUseCase: AuthUseCase;
  readonly profileUseCase: ProfileUseCase;
  readonly vehicleUseCase: VehicleUseCase;
  readonly odometerResetUseCase: OdometerResetUseCase;
  readonly fuelLogUseCase: FuelLogUseCase;
  readonly maintenanceUseCase: MaintenanceUseCase;
  readonly dashboardUseCase: DashboardUseCase;
  readonly analyticsUseCase: AnalyticsUseCase;
  readonly telegramLinkUseCase: TelegramLinkUseCase;
  readonly telegramBotService: TelegramBotService;
  readonly proactiveReminderUseCase: ProactiveReminderUseCase;
  readonly cleanupUseCase: CleanupUseCase;
  checkDatabaseHealth(): Promise<boolean>;
}

export function buildContainer(env: AppEnv = parseEnv()): AppContainer {
  const pool = createNeonPool(env.DATABASE_URL);
  const db = createDb(pool);
  const uow = new PgUnitOfWork(db);
  const eventBus = new InMemoryDomainEventBus();

  const clock = new SystemClock();
  const idGen = new UuidV7Generator();
  const hasher = new Argon2idHasher();
  const crypto = new NodeCryptoService();
  const tokenService = new JwtTokenService(env.JWT_ACCESS_SECRET, env.JWT_ACCESS_TTL_SECONDS);
  const rateLimiter = new PostgresRateLimiter(db, clock);

  const seeder = new VehicleSeeder();
  const evaluator = new MaintenanceEvaluator();
  const odometerTracker = new OdometerTracker();
  const recalculator = new FuelChainRecalculator();

  const authUseCase = new AuthUseCase({
    uow,
    hasher,
    tokenService,
    crypto,
    idGen,
    clock,
    registrationEnabled: env.REGISTRATION_ENABLED,
    refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
  });

  const profileUseCase = new ProfileUseCase({
    uow,
    crypto,
    idGen,
    clock,
    telegramBotUsername: env.TELEGRAM_BOT_USERNAME,
  });

  const vehicleUseCase = new VehicleUseCase({
    uow,
    seeder,
    evaluator,
    idGen,
    clock,
  });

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
    enableReserveStrategy: true,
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

  const dashboardUseCase = new DashboardUseCase({
    uow,
    evaluator,
    clock,
  });

  const analyticsUseCase = new AnalyticsUseCase({
    uow,
    clock,
  });

  const telegramLinkUseCase = new TelegramLinkUseCase({
    uow,
    crypto,
    clock,
  });

  const telegramBotService = new TelegramBotService({
    botToken: env.TELEGRAM_BOT_TOKEN,
    telegramLinkUseCase,
    profileUseCase,
    vehicleUseCase,
    fuelLogUseCase,
    maintenanceUseCase,
    dashboardUseCase,
  });

  const telegramNotifier = new TelegramNotificationChannel(telegramBotService);
  const cleanupRepo = new PgCleanupRepository(db);

  const proactiveReminderUseCase = new ProactiveReminderUseCase({
    uow,
    evaluator,
    channel: telegramNotifier,
    idGen,
    clock,
  });

  const cleanupUseCase = new CleanupUseCase({
    cleanupRepo,
    clock,
  });

  return {
    env,
    pool,
    db,
    uow,
    eventBus,
    rateLimiter,
    tokenService,
    authUseCase,
    profileUseCase,
    vehicleUseCase,
    odometerResetUseCase,
    fuelLogUseCase,
    maintenanceUseCase,
    dashboardUseCase,
    analyticsUseCase,
    telegramLinkUseCase,
    telegramBotService,
    proactiveReminderUseCase,
    cleanupUseCase,
    async checkDatabaseHealth(): Promise<boolean> {
      await db.execute(sql`SELECT 1`);
      return true;
    },
  };
}

const globalForJejakOdo = globalThis as unknown as {
  __jejakodoContainer?: AppContainer;
};

export function getContainer(): AppContainer {
  if (process.env.NODE_ENV === 'test') {
    return buildContainer();
  }
  if (!globalForJejakOdo.__jejakodoContainer) {
    globalForJejakOdo.__jejakodoContainer = buildContainer();
  }
  return globalForJejakOdo.__jejakodoContainer;
}
