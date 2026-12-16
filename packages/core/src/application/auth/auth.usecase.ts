import {
  AppError,
  ERROR_CODES,
  type LoginInput,
  type RegisterInput,
} from '@jejakodo/shared';
import type { UserRecord } from '../../domain/entities/user.entity.js';
import type {
  IClock,
  ICryptoService,
  IIdGenerator,
  IPasswordHasher,
  ITokenService,
} from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';

export interface PublicUserSummary {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly defaultVehicleId: string | null;
  readonly timezone: string;
}

export interface AuthSessionResult {
  readonly accessToken: string;
  readonly user: PublicUserSummary;
  readonly refreshTokenRaw: string;
  readonly refreshTokenExpiresAt: Date;
}

export interface AuthUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly hasher: IPasswordHasher;
  readonly tokenService: ITokenService;
  readonly crypto: ICryptoService;
  readonly idGen: IIdGenerator;
  readonly clock: IClock;
  readonly registrationEnabled: boolean;
  readonly refreshTokenTtlDays: number;
}

export function toPublicUserSummary(user: UserRecord): PublicUserSummary {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    defaultVehicleId: user.defaultVehicleId,
    timezone: user.timezone,
  };
}

export class AuthUseCase {
  constructor(private readonly deps: AuthUseCaseDeps) {}

  async register(input: RegisterInput, userAgent?: string | null): Promise<AuthSessionResult> {
    if (!this.deps.registrationEnabled) {
      throw new AppError(
        ERROR_CODES.REGISTRATION_DISABLED,
        403,
        'Pendaftaran publik saat ini dinonaktifkan.',
      );
    }

    const now = this.deps.clock.now();
    const passwordHash = await this.deps.hasher.hash(input.password);
    const refreshTokenRaw = this.deps.crypto.generateRandomHex(32);
    const refreshTokenHash = this.deps.crypto.sha256Hex(refreshTokenRaw);
    const refreshTokenExpiresAt = new Date(
      now.getTime() + this.deps.refreshTokenTtlDays * 86_400_000,
    );

    const user = await this.deps.uow.runInTransaction(async (repos) => {
      const existing = await repos.users.findByEmail(input.email);
      if (existing) {
        throw new AppError(
          ERROR_CODES.EMAIL_ALREADY_EXISTS,
          409,
          'Email sudah terdaftar.',
        );
      }

      const createdUser = await repos.users.create({
        id: this.deps.idGen.generateUuidV7(),
        name: input.name,
        email: input.email.toLowerCase(),
        passwordHash,
        telegramChatId: null,
        telegramUsername: null,
        defaultVehicleId: null,
        timezone: input.timezone,
        currency: 'IDR',
        distanceUnit: 'KM',
        reminderHour: 8,
        anomalyMinKmpl: 8,
        anomalyMaxKmpl: 100,
        createdAt: now,
        updatedAt: now,
      });

      await repos.refreshTokens.create({
        id: this.deps.idGen.generateUuidV7(),
        userId: createdUser.id,
        tokenHash: refreshTokenHash,
        userAgent: userAgent ?? null,
        expiresAt: refreshTokenExpiresAt,
        revokedAt: null,
        createdAt: now,
      });

      return createdUser;
    });

    const accessToken = await this.deps.tokenService.signAccessToken({
      sub: user.id,
      email: user.email,
    });

    return {
      accessToken,
      user: toPublicUserSummary(user),
      refreshTokenRaw,
      refreshTokenExpiresAt,
    };
  }

  async login(input: LoginInput, userAgent?: string | null): Promise<AuthSessionResult> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findByEmail(input.email);
      if (!user) {
        throw new AppError(
          ERROR_CODES.AUTH_INVALID_CREDENTIALS,
          401,
          'Email atau password salah.',
        );
      }

      const validPassword = await this.deps.hasher.verify(input.password, user.passwordHash);
      if (!validPassword) {
        throw new AppError(
          ERROR_CODES.AUTH_INVALID_CREDENTIALS,
          401,
          'Email atau password salah.',
        );
      }

      const refreshTokenRaw = this.deps.crypto.generateRandomHex(32);
      const refreshTokenHash = this.deps.crypto.sha256Hex(refreshTokenRaw);
      const refreshTokenExpiresAt = new Date(
        now.getTime() + this.deps.refreshTokenTtlDays * 86_400_000,
      );

      await repos.refreshTokens.create({
        id: this.deps.idGen.generateUuidV7(),
        userId: user.id,
        tokenHash: refreshTokenHash,
        userAgent: userAgent ?? null,
        expiresAt: refreshTokenExpiresAt,
        revokedAt: null,
        createdAt: now,
      });

      const accessToken = await this.deps.tokenService.signAccessToken({
        sub: user.id,
        email: user.email,
      });

      return {
        accessToken,
        user: toPublicUserSummary(user),
        refreshTokenRaw,
        refreshTokenExpiresAt,
      };
    });
  }

  async refresh(
    refreshTokenRaw: string | undefined,
    userAgent?: string | null,
  ): Promise<AuthSessionResult> {
    if (!refreshTokenRaw) {
      throw new AppError(
        ERROR_CODES.AUTH_REFRESH_INVALID,
        401,
        'Refresh token tidak ditemukan.',
      );
    }

    const now = this.deps.clock.now();
    const tokenHash = this.deps.crypto.sha256Hex(refreshTokenRaw);

    return this.deps.uow.runInTransaction(async (repos) => {
      const existing = await repos.refreshTokens.findByTokenHash(tokenHash);
      if (!existing) {
        throw new AppError(
          ERROR_CODES.AUTH_REFRESH_INVALID,
          401,
          'Refresh token tidak valid.',
        );
      }

      if (existing.revokedAt !== null) {
        // Token reuse detection: cabut seluruh sesi aktif user tersebut
        await repos.refreshTokens.revokeAllForUser(existing.userId, now);
        throw new AppError(
          ERROR_CODES.AUTH_REFRESH_INVALID,
          401,
          'Sesi dicabut karena terdeteksi pemakaian ulang refresh token.',
        );
      }

      if (existing.expiresAt.getTime() <= now.getTime()) {
        throw new AppError(
          ERROR_CODES.AUTH_REFRESH_INVALID,
          401,
          'Refresh token telah kedaluwarsa.',
        );
      }

      const user = await repos.users.findById(existing.userId);
      if (!user) {
        throw new AppError(
          ERROR_CODES.AUTH_REFRESH_INVALID,
          401,
          'Pengguna sesi tidak ditemukan.',
        );
      }

      await repos.refreshTokens.revokeById(existing.id, now);

      const newRefreshRaw = this.deps.crypto.generateRandomHex(32);
      const newRefreshHash = this.deps.crypto.sha256Hex(newRefreshRaw);
      const refreshTokenExpiresAt = new Date(
        now.getTime() + this.deps.refreshTokenTtlDays * 86_400_000,
      );

      await repos.refreshTokens.create({
        id: this.deps.idGen.generateUuidV7(),
        userId: user.id,
        tokenHash: newRefreshHash,
        userAgent: userAgent ?? null,
        expiresAt: refreshTokenExpiresAt,
        revokedAt: null,
        createdAt: now,
      });

      const accessToken = await this.deps.tokenService.signAccessToken({
        sub: user.id,
        email: user.email,
      });

      return {
        accessToken,
        user: toPublicUserSummary(user),
        refreshTokenRaw: newRefreshRaw,
        refreshTokenExpiresAt,
      };
    });
  }

  async logout(refreshTokenRaw?: string): Promise<void> {
    if (!refreshTokenRaw) return;
    const now = this.deps.clock.now();
    const tokenHash = this.deps.crypto.sha256Hex(refreshTokenRaw);

    await this.deps.uow.runInTransaction(async (repos) => {
      const existing = await repos.refreshTokens.findByTokenHash(tokenHash);
      if (existing && existing.revokedAt === null) {
        await repos.refreshTokens.revokeById(existing.id, now);
      }
    });
  }
}
