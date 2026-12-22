import { and, eq, gt, isNotNull, isNull, sql } from 'drizzle-orm';
import type { UserRecord } from '../../../../domain/entities/user.entity.js';
import type {
  IRefreshTokenRepository,
  ITelegramLinkTokenRepository,
  IUserRepository,
  RefreshTokenRecord,
  TelegramLinkTokenRecord,
} from '../../../../domain/ports/repositories.port.js';
import {
  mapRefreshTokenRow,
  mapTelegramLinkTokenRow,
  mapUserRow,
  type DbExecutor,
} from '../mappers.js';
import { refreshTokens, telegramLinkTokens, users } from '../schema.js';

export class PgUserRepository implements IUserRepository {
  constructor(private readonly db: DbExecutor) {}

  async findById(id: string): Promise<UserRecord | null> {
    const rows = await this.db.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    const rows = await this.db
      .select()
      .from(users)
      .where(sql`LOWER(${users.email}) = ${normalized}`)
      .limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  }

  async findByTelegramChatId(chatId: number): Promise<UserRecord | null> {
    const rows = await this.db
      .select()
      .from(users)
      .where(eq(users.telegramChatId, chatId))
      .limit(1);
    return rows[0] ? mapUserRow(rows[0]) : null;
  }

  async findAllWithTelegramLinked(): Promise<UserRecord[]> {
    const rows = await this.db
      .select()
      .from(users)
      .where(isNotNull(users.telegramChatId));
    return rows.map(mapUserRow);
  }

  async create(user: UserRecord): Promise<UserRecord> {
    const rows = await this.db
      .insert(users)
      .values({
        id: user.id,
        name: user.name,
        email: user.email.toLowerCase(),
        passwordHash: user.passwordHash,
        telegramChatId: user.telegramChatId,
        telegramUsername: user.telegramUsername,
        defaultVehicleId: user.defaultVehicleId,
        timezone: user.timezone,
        currency: user.currency,
        distanceUnit: user.distanceUnit,
        reminderHour: user.reminderHour,
        anomalyMinKmpl: user.anomalyMinKmpl,
        anomalyMaxKmpl: user.anomalyMaxKmpl,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      })
      .returning();
    return mapUserRow(rows[0]!);
  }

  async update(id: string, patch: Partial<UserRecord>): Promise<UserRecord> {
    const rows = await this.db
      .update(users)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.email !== undefined ? { email: patch.email.toLowerCase() } : {}),
        ...(patch.passwordHash !== undefined ? { passwordHash: patch.passwordHash } : {}),
        ...(patch.telegramChatId !== undefined ? { telegramChatId: patch.telegramChatId } : {}),
        ...(patch.telegramUsername !== undefined
          ? { telegramUsername: patch.telegramUsername }
          : {}),
        ...(patch.defaultVehicleId !== undefined
          ? { defaultVehicleId: patch.defaultVehicleId }
          : {}),
        ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
        ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
        ...(patch.distanceUnit !== undefined ? { distanceUnit: patch.distanceUnit } : {}),
        ...(patch.reminderHour !== undefined ? { reminderHour: patch.reminderHour } : {}),
        ...(patch.anomalyMinKmpl !== undefined ? { anomalyMinKmpl: patch.anomalyMinKmpl } : {}),
        ...(patch.anomalyMaxKmpl !== undefined ? { anomalyMaxKmpl: patch.anomalyMaxKmpl } : {}),
        updatedAt: patch.updatedAt ?? new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    return mapUserRow(rows[0]!);
  }
}

export class PgRefreshTokenRepository implements IRefreshTokenRepository {
  constructor(private readonly db: DbExecutor) {}

  async create(token: RefreshTokenRecord): Promise<RefreshTokenRecord> {
    const rows = await this.db
      .insert(refreshTokens)
      .values({
        id: token.id,
        userId: token.userId,
        tokenHash: token.tokenHash,
        userAgent: token.userAgent,
        expiresAt: token.expiresAt,
        revokedAt: token.revokedAt,
        createdAt: token.createdAt,
      })
      .returning();
    return mapRefreshTokenRow(rows[0]!);
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const rows = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);
    return rows[0] ? mapRefreshTokenRow(rows[0]) : null;
  }

  async revokeById(id: string, revokedAt: Date): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt })
      .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)));
  }

  async revokeAllForUser(userId: string, revokedAt: Date): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
  }
}

export class PgTelegramLinkTokenRepository implements ITelegramLinkTokenRepository {
  constructor(private readonly db: DbExecutor) {}

  async invalidatePendingForUser(userId: string, usedAt: Date): Promise<void> {
    await this.db
      .update(telegramLinkTokens)
      .set({ usedAt })
      .where(and(eq(telegramLinkTokens.userId, userId), isNull(telegramLinkTokens.usedAt)));
  }

  async create(token: TelegramLinkTokenRecord): Promise<TelegramLinkTokenRecord> {
    const rows = await this.db
      .insert(telegramLinkTokens)
      .values({
        id: token.id,
        userId: token.userId,
        tokenHash: token.tokenHash,
        shortCodeHash: token.shortCodeHash,
        expiresAt: token.expiresAt,
        usedAt: token.usedAt,
        createdAt: token.createdAt,
      })
      .returning();
    return mapTelegramLinkTokenRow(rows[0]!);
  }

  async findValidByTokenHash(
    tokenHash: string,
    now: Date,
  ): Promise<TelegramLinkTokenRecord | null> {
    const rows = await this.db
      .select()
      .from(telegramLinkTokens)
      .where(
        and(
          eq(telegramLinkTokens.tokenHash, tokenHash),
          isNull(telegramLinkTokens.usedAt),
          gt(telegramLinkTokens.expiresAt, now),
        ),
      )
      .limit(1);
    return rows[0] ? mapTelegramLinkTokenRow(rows[0]) : null;
  }

  async findValidByShortCodeHash(
    shortCodeHash: string,
    now: Date,
  ): Promise<TelegramLinkTokenRecord | null> {
    const rows = await this.db
      .select()
      .from(telegramLinkTokens)
      .where(
        and(
          eq(telegramLinkTokens.shortCodeHash, shortCodeHash),
          isNull(telegramLinkTokens.usedAt),
          gt(telegramLinkTokens.expiresAt, now),
        ),
      )
      .limit(1);
    return rows[0] ? mapTelegramLinkTokenRow(rows[0]) : null;
  }

  async markUsed(id: string, usedAt: Date): Promise<void> {
    await this.db
      .update(telegramLinkTokens)
      .set({ usedAt })
      .where(eq(telegramLinkTokens.id, id));
  }
}
