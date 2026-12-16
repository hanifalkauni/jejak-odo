import { AppError, ERROR_CODES, type UpdateProfileInput } from '@jejakodo/shared';
import type { UserRecord } from '../../domain/entities/user.entity.js';
import type { IClock, ICryptoService, IIdGenerator } from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';

export interface UserProfileView {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly defaultVehicleId: string | null;
  readonly timezone: string;
  readonly currency: string;
  readonly distanceUnit: string;
  readonly reminderHour: number;
  readonly anomalyMinKmpl: number;
  readonly anomalyMaxKmpl: number;
  readonly telegramLinked: boolean;
  readonly telegramUsername: string | null;
}

export interface TelegramStatusView {
  readonly linked: boolean;
  readonly telegramUsername: string | null;
  readonly telegramChatIdMasked: string | null;
}

export interface TelegramLinkTokenView {
  readonly deepLinkUrl: string;
  readonly shortCode: string;
  readonly expiresAt: string;
}

export interface ProfileUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly crypto: ICryptoService;
  readonly idGen: IIdGenerator;
  readonly clock: IClock;
  readonly telegramBotUsername: string;
}

function toProfileView(user: UserRecord): UserProfileView {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    defaultVehicleId: user.defaultVehicleId,
    timezone: user.timezone,
    currency: user.currency,
    distanceUnit: user.distanceUnit,
    reminderHour: user.reminderHour,
    anomalyMinKmpl: user.anomalyMinKmpl,
    anomalyMaxKmpl: user.anomalyMaxKmpl,
    telegramLinked: user.telegramChatId !== null,
    telegramUsername: user.telegramUsername,
  };
}

function maskChatId(chatId: number | null): string | null {
  if (chatId === null) return null;
  const raw = String(chatId);
  if (raw.length <= 4) return '******';
  return `******${raw.slice(-4)}`;
}

export class ProfileUseCase {
  constructor(private readonly deps: ProfileUseCaseDeps) {}

  async getMe(userId: string): Promise<UserProfileView> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }
      return toProfileView(user);
    });
  }

  async updateMe(userId: string, input: UpdateProfileInput): Promise<UserProfileView> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      if (input.defaultVehicleId !== undefined && input.defaultVehicleId !== null) {
        const vehicle = await repos.vehicles.findByIdForUser(input.defaultVehicleId, userId);
        if (!vehicle) {
          throw new AppError(
            ERROR_CODES.VEHICLE_NOT_FOUND,
            404,
            'Motor tidak ditemukan atau bukan milik akun Anda.',
          );
        }
        if (vehicle.isArchived) {
          throw new AppError(
            ERROR_CODES.CANNOT_SET_ARCHIVED_DEFAULT,
            422,
            'Motor yang diarsipkan tidak dapat dijadikan motor aktif default.',
          );
        }
      }

      const nextMin = input.anomalyMinKmpl ?? user.anomalyMinKmpl;
      const nextMax = input.anomalyMaxKmpl ?? user.anomalyMaxKmpl;
      if (nextMax <= nextMin) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          400,
          'anomalyMaxKmpl harus lebih besar dari anomalyMinKmpl.',
          { anomalyMinKmpl: nextMin, anomalyMaxKmpl: nextMax },
        );
      }

      const updated = await repos.users.update(userId, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.reminderHour !== undefined ? { reminderHour: input.reminderHour } : {}),
        ...(input.defaultVehicleId !== undefined
          ? { defaultVehicleId: input.defaultVehicleId }
          : {}),
        ...(input.anomalyMinKmpl !== undefined ? { anomalyMinKmpl: input.anomalyMinKmpl } : {}),
        ...(input.anomalyMaxKmpl !== undefined ? { anomalyMaxKmpl: input.anomalyMaxKmpl } : {}),
        updatedAt: now,
      });

      return toProfileView(updated);
    });
  }

  async getTelegramStatus(userId: string): Promise<TelegramStatusView> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }
      return {
        linked: user.telegramChatId !== null,
        telegramUsername: user.telegramUsername,
        telegramChatIdMasked: maskChatId(user.telegramChatId),
      };
    });
  }

  async createTelegramLinkToken(userId: string): Promise<TelegramLinkTokenView> {
    const now = this.deps.clock.now();
    const expiresAt = new Date(now.getTime() + 10 * 60_000); // TTL 10 menit
    const rawToken = this.deps.crypto.generateRandomHex(24); // 48 char hex (< 64 batas Telegram start param)
    const shortCode = this.deps.crypto.generateShortLinkCode();

    await this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      await repos.telegramLinkTokens.invalidatePendingForUser(userId, now);

      await repos.telegramLinkTokens.create({
        id: this.deps.idGen.generateUuidV7(),
        userId,
        tokenHash: this.deps.crypto.sha256Hex(rawToken),
        shortCodeHash: this.deps.crypto.sha256Hex(shortCode.toUpperCase()),
        expiresAt,
        usedAt: null,
        createdAt: now,
      });
    });

    return {
      deepLinkUrl: `https://t.me/${this.deps.telegramBotUsername}?start=${rawToken}`,
      shortCode,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async unlinkTelegram(userId: string): Promise<void> {
    const now = this.deps.clock.now();

    await this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      await repos.users.update(userId, {
        telegramChatId: null,
        telegramUsername: null,
        updatedAt: now,
      });
      await repos.telegram.deleteSessionByUserId(userId);
    });
  }
}
