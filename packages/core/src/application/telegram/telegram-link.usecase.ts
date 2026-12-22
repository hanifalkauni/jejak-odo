import { AppError, ERROR_CODES, type TelegramFlowType } from '@jejakodo/shared';
import type { TelegramSessionRecord } from '../../domain/ports/repositories.port.js';
import type { UserRecord } from '../../domain/entities/user.entity.js';
import type { VehicleRecord } from '../../domain/entities/vehicle.entity.js';
import type { IClock, ICryptoService } from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';

export const TELEGRAM_SESSION_TTL_MS = 15 * 60_000;

export interface TelegramLinkResult {
  readonly user: UserRecord;
  readonly activeVehicle: VehicleRecord | null;
  readonly activeVehicleCount: number;
}

export interface TelegramChatContext {
  readonly user: UserRecord;
  readonly activeVehicle: VehicleRecord | null;
  readonly vehicles: ReadonlyArray<VehicleRecord>;
}

export type SessionLookupResult =
  | { readonly status: 'NONE' }
  | { readonly status: 'EXPIRED' }
  | { readonly status: 'VALID'; readonly session: TelegramSessionRecord };

export type UndoableLogSummary =
  | {
      readonly kind: 'FUEL';
      readonly logId: string;
      readonly vehicleId: string;
      readonly vehicleName: string;
      readonly odometer: number;
      readonly liters: number;
      readonly totalCost: number | null;
      readonly loggedAt: Date;
      readonly createdAt: Date;
    }
  | {
      readonly kind: 'MAINTENANCE';
      readonly logId: string;
      readonly vehicleId: string;
      readonly vehicleName: string;
      readonly itemName: string;
      readonly odometer: number;
      readonly cost: number | null;
      readonly servicedAt: Date;
      readonly createdAt: Date;
    };

export interface TelegramLinkUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly crypto: ICryptoService;
  readonly clock: IClock;
}

function selectActiveVehicle(
  defaultVehicleId: string | null,
  vehicles: ReadonlyArray<VehicleRecord>,
): VehicleRecord | null {
  if (vehicles.length === 0) return null;
  if (defaultVehicleId) {
    const matched = vehicles.find((v) => v.id === defaultVehicleId && !v.isArchived);
    if (matched) return matched;
  }
  return vehicles.find((v) => !v.isArchived) ?? null;
}

export class TelegramLinkUseCase {
  constructor(private readonly deps: TelegramLinkUseCaseDeps) {}

  async linkAccountByToken(
    rawToken: string,
    chatId: number,
    telegramUsername: string | null,
  ): Promise<TelegramLinkResult> {
    const token = rawToken.trim();
    if (!token) {
      throw new AppError(
        ERROR_CODES.INVALID_LINK_TOKEN,
        422,
        'Token tautan Telegram tidak valid.',
      );
    }

    const now = this.deps.clock.now();
    const tokenHash = this.deps.crypto.sha256Hex(token);

    return this.deps.uow.runInTransaction(async (repos) => {
      const record = await repos.telegramLinkTokens.findValidByTokenHash(tokenHash, now);
      if (!record) {
        throw new AppError(
          ERROR_CODES.INVALID_LINK_TOKEN,
          422,
          'Token tautan tidak valid atau sudah kedaluwarsa. Silakan buat ulang di aplikasi web.',
        );
      }

      return this.finalizeLink(repos, record.id, record.userId, chatId, telegramUsername, now);
    });
  }

  async linkAccountByShortCode(
    shortCode: string,
    chatId: number,
    telegramUsername: string | null,
  ): Promise<TelegramLinkResult> {
    const normalized = shortCode.trim().toUpperCase();
    if (!normalized) {
      throw new AppError(
        ERROR_CODES.INVALID_LINK_TOKEN,
        422,
        'Kode tautan Telegram tidak valid.',
      );
    }

    const now = this.deps.clock.now();
    const shortCodeHash = this.deps.crypto.sha256Hex(normalized);

    return this.deps.uow.runInTransaction(async (repos) => {
      const record = await repos.telegramLinkTokens.findValidByShortCodeHash(shortCodeHash, now);
      if (!record) {
        throw new AppError(
          ERROR_CODES.INVALID_LINK_TOKEN,
          422,
          'Kode tautan salah atau sudah kedaluwarsa (berlaku 10 menit).',
        );
      }

      return this.finalizeLink(repos, record.id, record.userId, chatId, telegramUsername, now);
    });
  }

  private async finalizeLink(
    repos: Parameters<Parameters<IUnitOfWork['runInTransaction']>[0]>[0],
    tokenId: string,
    targetUserId: string,
    chatId: number,
    telegramUsername: string | null,
    now: Date,
  ): Promise<TelegramLinkResult> {
    const existingOwner = await repos.users.findByTelegramChatId(chatId);
    if (existingOwner && existingOwner.id !== targetUserId) {
      throw new AppError(
        ERROR_CODES.TELEGRAM_ALREADY_LINKED,
        409,
        'Akun Telegram ini sudah terhubung dengan akun JejakOdo lain. Jalankan /unlink terlebih dahulu jika ingin berpindah akun.',
      );
    }

    const targetUser = await repos.users.findById(targetUserId);
    if (!targetUser) {
      throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
    }

    const updatedUser = await repos.users.update(targetUserId, {
      telegramChatId: chatId,
      telegramUsername,
      updatedAt: now,
    });

    await repos.telegramLinkTokens.markUsed(tokenId, now);
    await repos.telegram.deleteSession(chatId);

    const activeVehicles = await repos.vehicles.findAllByUser(updatedUser.id, false);
    const activeVehicle = selectActiveVehicle(updatedUser.defaultVehicleId, activeVehicles);

    return {
      user: updatedUser,
      activeVehicle,
      activeVehicleCount: activeVehicles.length,
    };
  }

  async resolveUserByChatId(chatId: number): Promise<TelegramChatContext | null> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findByTelegramChatId(chatId);
      if (!user) return null;

      const vehicles = await repos.vehicles.findAllByUser(user.id, false);
      const activeVehicle = selectActiveVehicle(user.defaultVehicleId, vehicles);

      return {
        user,
        activeVehicle,
        vehicles,
      };
    });
  }

  /**
   * Mengklaim update_id Telegram secara atomik & idempoten (aman terhadap concurrent webhook retry).
   * Mengembalikan false jika update_id sudah pernah diklaim sebelumnya.
   */
  async tryClaimUpdate(updateId: number): Promise<boolean> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      return repos.telegram.markProcessedUpdate(updateId, now);
    });
  }

  async getValidSession(chatId: number): Promise<SessionLookupResult> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const session = await repos.telegram.getSession(chatId);
      if (!session) {
        return { status: 'NONE' };
      }
      if (session.expiresAt.getTime() <= now.getTime()) {
        await repos.telegram.deleteSession(chatId);
        return { status: 'EXPIRED' };
      }
      return { status: 'VALID', session };
    });
  }

  async saveSession(
    chatId: number,
    userId: string,
    flowType: TelegramFlowType,
    step: string,
    payloadJson: Record<string, unknown>,
  ): Promise<TelegramSessionRecord> {
    const now = this.deps.clock.now();
    const expiresAt = new Date(now.getTime() + TELEGRAM_SESSION_TTL_MS);
    const session: TelegramSessionRecord = {
      telegramChatId: chatId,
      userId,
      flowType,
      step,
      payloadJson,
      expiresAt,
      updatedAt: now,
    };

    await this.deps.uow.runInTransaction(async (repos) => {
      await repos.telegram.upsertSession(session);
    });

    return session;
  }

  async clearSession(chatId: number): Promise<void> {
    await this.deps.uow.runInTransaction(async (repos) => {
      await repos.telegram.deleteSession(chatId);
    });
  }

  async resolveOwnedFuelLogVehicle(
    userId: string,
    logId: string,
  ): Promise<{ vehicleId: string; vehicleName: string } | null> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const log = await repos.fuelLogs.findById(logId);
      if (!log) return null;
      const vehicle = await repos.vehicles.findByIdForUser(log.vehicleId, userId);
      if (!vehicle) return null;
      return { vehicleId: vehicle.id, vehicleName: vehicle.name };
    });
  }

  async resolveOwnedMaintenanceLogVehicle(
    userId: string,
    logId: string,
  ): Promise<{ vehicleId: string; vehicleName: string } | null> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const log = await repos.maintenanceItems.findLogById(logId);
      if (!log) return null;
      const vehicle = await repos.vehicles.findByIdForUser(log.vehicleId, userId);
      if (!vehicle) return null;
      return { vehicleId: vehicle.id, vehicleName: vehicle.name };
    });
  }

  async resolveOwnedMaintenanceItemVehicle(
    userId: string,
    itemId: string,
  ): Promise<{ vehicleId: string; vehicleName: string; itemName: string } | null> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const item = await repos.maintenanceItems.findItemById(itemId);
      if (!item) return null;
      const vehicle = await repos.vehicles.findByIdForUser(item.vehicleId, userId);
      if (!vehicle) return null;
      return { vehicleId: vehicle.id, vehicleName: vehicle.name, itemName: item.name };
    });
  }

  async findLastUndoableLog(userId: string, vehicleId: string): Promise<UndoableLogSummary | null> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!vehicle) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      const [fuelPage, maintPage, items] = await Promise.all([
        repos.fuelLogs.findPaginatedByVehicle(vehicleId, { page: 1, limit: 1 }),
        repos.maintenanceItems.findPaginatedLogsByVehicle(vehicleId, { page: 1, limit: 1 }),
        repos.maintenanceItems.findItemsByVehicle(vehicleId, true),
      ]);

      const latestFuel = fuelPage.items[0] ?? null;
      const latestMaint = maintPage.items[0] ?? null;

      if (!latestFuel && !latestMaint) {
        return null;
      }

      if (latestFuel && (!latestMaint || latestFuel.createdAt >= latestMaint.createdAt)) {
        return {
          kind: 'FUEL',
          logId: latestFuel.id,
          vehicleId: vehicle.id,
          vehicleName: vehicle.name,
          odometer: latestFuel.odometer,
          liters: latestFuel.liters,
          totalCost: latestFuel.totalCost,
          loggedAt: latestFuel.loggedAt,
          createdAt: latestFuel.createdAt,
        };
      }

      if (latestMaint) {
        const item = items.find((i) => i.id === latestMaint.maintenanceItemId);
        return {
          kind: 'MAINTENANCE',
          logId: latestMaint.id,
          vehicleId: vehicle.id,
          vehicleName: vehicle.name,
          itemName: item?.name ?? 'Servis Komponen',
          odometer: latestMaint.odometer,
          cost: latestMaint.cost,
          servicedAt: latestMaint.servicedAt,
          createdAt: latestMaint.createdAt,
        };
      }

      return null;
    });
  }
}
