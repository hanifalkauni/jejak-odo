import { sql } from 'drizzle-orm';
import type {
  IUnitOfWork,
  TransactionalRepositories,
} from '../../../domain/ports/unit-of-work.port.js';
import type { JejakOdoDb } from './client.js';
import type { DbExecutor } from './mappers.js';
import { PgFuelLogRepository } from './repositories/fuel-log.repository.js';
import { PgMaintenanceRepository } from './repositories/maintenance.repository.js';
import { PgNotificationRepository } from './repositories/notification.repository.js';
import { PgOdometerResetRepository } from './repositories/odometer-reset.repository.js';
import { PgTelegramRepository } from './repositories/telegram.repository.js';
import {
  PgRefreshTokenRepository,
  PgTelegramLinkTokenRepository,
  PgUserRepository,
} from './repositories/user.repository.js';
import { PgVehicleRepository } from './repositories/vehicle.repository.js';

export function createPgRepositories(db: DbExecutor): TransactionalRepositories {
  return {
    users: new PgUserRepository(db),
    refreshTokens: new PgRefreshTokenRepository(db),
    telegramLinkTokens: new PgTelegramLinkTokenRepository(db),
    vehicles: new PgVehicleRepository(db),
    odometerResets: new PgOdometerResetRepository(db),
    fuelLogs: new PgFuelLogRepository(db),
    maintenanceItems: new PgMaintenanceRepository(db),
    notifications: new PgNotificationRepository(db),
    telegram: new PgTelegramRepository(db),
  };
}

export class PgUnitOfWork implements IUnitOfWork {
  constructor(private readonly db: JejakOdoDb) {}

  async runInTransaction<T>(
    work: (repos: TransactionalRepositories) => Promise<T>,
    options?: { lockVehicleId?: string },
  ): Promise<T> {
    return this.db.transaction(async (tx) => {
      if (options?.lockVehicleId) {
        await tx.execute(
          sql`SELECT id FROM vehicles WHERE id = ${options.lockVehicleId} FOR UPDATE`,
        );
      }
      const repos = createPgRepositories(tx);
      return work(repos);
    });
  }
}
