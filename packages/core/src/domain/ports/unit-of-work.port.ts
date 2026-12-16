import type {
  IFuelLogRepository,
  IMaintenanceRepository,
  INotificationRepository,
  IOdometerResetRepository,
  IRefreshTokenRepository,
  ITelegramLinkTokenRepository,
  ITelegramRepository,
  IUserRepository,
  IVehicleRepository,
} from './repositories.port.js';

export interface TransactionalRepositories {
  users: IUserRepository;
  refreshTokens: IRefreshTokenRepository;
  telegramLinkTokens: ITelegramLinkTokenRepository;
  vehicles: IVehicleRepository;
  odometerResets: IOdometerResetRepository;
  fuelLogs: IFuelLogRepository;
  maintenanceItems: IMaintenanceRepository;
  notifications: INotificationRepository;
  telegram: ITelegramRepository;
}

export interface IUnitOfWork {
  /**
   * Menjalankan callback dalam transaksi SQL atomik.
   * Jika lockVehicleId diberikan, PgUnitOfWork mengeksekusi
   * `SELECT id FROM vehicles WHERE id = $1 FOR UPDATE` sebelum mutasi,
   * menjamin eksekusi serial lintas serverless container di Vercel.
   */
  runInTransaction<T>(
    work: (repos: TransactionalRepositories) => Promise<T>,
    options?: { lockVehicleId?: string },
  ): Promise<T>;
}
