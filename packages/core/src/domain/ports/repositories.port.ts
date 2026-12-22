import type {
  AlertStatus,
  FuelCalculationStatus,
  NotificationChannel,
  TelegramFlowType,
} from '@jejakodo/shared';
import type { FuelLogRecord } from '../entities/fuel-log.entity.js';
import type {
  MaintenanceItemRecord,
  MaintenanceLogRecord,
  ServiceSessionRecord,
} from '../entities/maintenance.entity.js';
import type { UserRecord } from '../entities/user.entity.js';
import type {
  OdometerResetRecord,
  OdometerSnapshot,
  VehicleRecord,
} from '../entities/vehicle.entity.js';

export interface IOdometerReader {
  getOdometerSnapshot(vehicleId: string): Promise<OdometerSnapshot | null>;
}

export interface IOdometerUpdater {
  updateCurrentOdometer(vehicleId: string, displayOdo: number): Promise<void>;
}

export interface IUserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findByTelegramChatId(chatId: number): Promise<UserRecord | null>;
  findAllWithTelegramLinked(): Promise<UserRecord[]>;
  create(user: UserRecord): Promise<UserRecord>;
  update(id: string, patch: Partial<UserRecord>): Promise<UserRecord>;
}

export interface IVehicleRepository extends IOdometerReader, IOdometerUpdater {
  findById(id: string): Promise<VehicleRecord | null>;
  findByIdForUser(id: string, userId: string): Promise<VehicleRecord | null>;
  findAllByUser(userId: string, includeArchived?: boolean): Promise<VehicleRecord[]>;
  findFirstActiveByUserExcluding(
    userId: string,
    excludeVehicleId: string,
  ): Promise<VehicleRecord | null>;
  create(vehicle: VehicleRecord): Promise<VehicleRecord>;
  update(id: string, patch: Partial<VehicleRecord>): Promise<VehicleRecord>;
  delete(id: string): Promise<void>;
}

export interface RefreshTokenRecord {
  readonly id: string;
  readonly userId: string;
  readonly tokenHash: string;
  readonly userAgent: string | null;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
}

export interface IRefreshTokenRepository {
  create(token: RefreshTokenRecord): Promise<RefreshTokenRecord>;
  findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeById(id: string, revokedAt: Date): Promise<void>;
  revokeAllForUser(userId: string, revokedAt: Date): Promise<void>;
}

export interface TelegramLinkTokenRecord {
  readonly id: string;
  readonly userId: string;
  readonly tokenHash: string;
  readonly shortCodeHash: string;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly createdAt: Date;
}

export interface ITelegramLinkTokenRepository {
  invalidatePendingForUser(userId: string, usedAt: Date): Promise<void>;
  create(token: TelegramLinkTokenRecord): Promise<TelegramLinkTokenRecord>;
  findValidByTokenHash(tokenHash: string, now: Date): Promise<TelegramLinkTokenRecord | null>;
  findValidByShortCodeHash(
    shortCodeHash: string,
    now: Date,
  ): Promise<TelegramLinkTokenRecord | null>;
  markUsed(id: string, usedAt: Date): Promise<void>;
}

export interface IOdometerResetRepository {
  findAllByVehicle(vehicleId: string): Promise<OdometerResetRecord[]>;
  getMaxEffectiveOdometer(vehicleId: string): Promise<number | null>;
  create(reset: OdometerResetRecord): Promise<OdometerResetRecord>;
}

export interface FuelLogPageQuery {
  readonly page: number;
  readonly limit: number;
  readonly from?: Date;
  readonly to?: Date;
  readonly status?: FuelCalculationStatus;
}

export interface MaintenanceLogPageQuery {
  readonly page: number;
  readonly limit: number;
  readonly maintenanceItemId?: string;
}

export interface IFuelLogRepository {
  findById(id: string): Promise<FuelLogRecord | null>;
  findAllOrderedChronologically(vehicleId: string): Promise<FuelLogRecord[]>;
  findPaginatedByVehicle(
    vehicleId: string,
    query: FuelLogPageQuery,
  ): Promise<{ items: FuelLogRecord[]; total: number }>;
  getMaxEffectiveOdometer(vehicleId: string): Promise<number | null>;
  create(log: FuelLogRecord): Promise<FuelLogRecord>;
  update(id: string, patch: Partial<FuelLogRecord>): Promise<FuelLogRecord>;
  updateMany(updates: ReadonlyArray<{ id: string; patch: Partial<FuelLogRecord> }>): Promise<void>;
  delete(id: string): Promise<void>;
}

export interface IMaintenanceRepository {
  findItemsByVehicle(vehicleId: string, includeInactive?: boolean): Promise<MaintenanceItemRecord[]>;
  findItemById(id: string): Promise<MaintenanceItemRecord | null>;
  createItems(items: ReadonlyArray<MaintenanceItemRecord>): Promise<MaintenanceItemRecord[]>;
  updateItem(id: string, patch: Partial<MaintenanceItemRecord>): Promise<MaintenanceItemRecord>;
  findLogById(id: string): Promise<MaintenanceLogRecord | null>;
  findLogsByItem(itemId: string): Promise<MaintenanceLogRecord[]>;
  findLogsByVehicle(vehicleId: string): Promise<MaintenanceLogRecord[]>;
  findPaginatedLogsByVehicle(
    vehicleId: string,
    query: MaintenanceLogPageQuery,
  ): Promise<{ items: MaintenanceLogRecord[]; total: number }>;
  findLatestLogByItem(itemId: string): Promise<MaintenanceLogRecord | null>;
  getMaxEffectiveOdometer(vehicleId: string): Promise<number | null>;
  findSessionsByVehicle(vehicleId: string): Promise<ServiceSessionRecord[]>;
  createSession(session: ServiceSessionRecord): Promise<ServiceSessionRecord>;
  createLog(log: MaintenanceLogRecord): Promise<MaintenanceLogRecord>;
  updateLog(id: string, patch: Partial<MaintenanceLogRecord>): Promise<MaintenanceLogRecord>;
  deleteLog(id: string): Promise<void>;
}

export interface NotificationLogRecord {
  readonly id: string;
  readonly userId: string;
  readonly vehicleId: string;
  readonly maintenanceItemId: string;
  readonly channel: NotificationChannel;
  readonly statusSent: AlertStatus;
  readonly sentAt: Date;
}

export interface INotificationRepository {
  create(log: NotificationLogRecord): Promise<NotificationLogRecord>;
}

export interface TelegramSessionRecord {
  readonly telegramChatId: number;
  readonly userId: string;
  readonly flowType: TelegramFlowType;
  readonly step: string;
  readonly payloadJson: Record<string, unknown>;
  readonly expiresAt: Date;
  readonly updatedAt: Date;
}

export interface ITelegramRepository {
  hasProcessedUpdate(updateId: number): Promise<boolean>;
  markProcessedUpdate(updateId: number, processedAt: Date): Promise<boolean>;
  getSession(chatId: number): Promise<TelegramSessionRecord | null>;
  upsertSession(session: TelegramSessionRecord): Promise<void>;
  deleteSession(chatId: number): Promise<void>;
  deleteSessionByUserId(userId: string): Promise<void>;
}

export interface CleanupSummary {
  readonly deletedTokens: number;
  readonly deletedRefreshTokens: number;
  readonly deletedSessions: number;
  readonly deletedUpdates: number;
  readonly deletedRateLimits: number;
}

export interface ICleanupRepository {
  purgeExpired(params: {
    now: Date;
    usedTokenCutoff: Date;
    processedUpdateCutoff: Date;
    refreshTokenCutoff: Date;
  }): Promise<CleanupSummary>;
}
