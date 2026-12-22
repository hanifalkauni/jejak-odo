import { and, isNotNull, lt, or } from 'drizzle-orm';
import type {
  CleanupSummary,
  ICleanupRepository,
} from '../../../../domain/ports/repositories.port.js';
import type { JejakOdoDb } from '../client.js';
import {
  rateLimitBuckets,
  refreshTokens,
  telegramLinkTokens,
  telegramProcessedUpdates,
  telegramSessions,
} from '../schema.js';

export class PgCleanupRepository implements ICleanupRepository {
  constructor(private readonly db: JejakOdoDb) {}

  async purgeExpired(params: {
    now: Date;
    usedTokenCutoff: Date;
    processedUpdateCutoff: Date;
    refreshTokenCutoff: Date;
  }): Promise<CleanupSummary> {
    const deletedLinkTokenRows = await this.db
      .delete(telegramLinkTokens)
      .where(
        or(
          lt(telegramLinkTokens.expiresAt, params.now),
          and(
            isNotNull(telegramLinkTokens.usedAt),
            lt(telegramLinkTokens.usedAt, params.usedTokenCutoff),
          ),
        ),
      )
      .returning({ id: telegramLinkTokens.id });

    const deletedRefreshTokenRows = await this.db
      .delete(refreshTokens)
      .where(
        or(
          lt(refreshTokens.expiresAt, params.refreshTokenCutoff),
          and(
            isNotNull(refreshTokens.revokedAt),
            lt(refreshTokens.revokedAt, params.refreshTokenCutoff),
          ),
        ),
      )
      .returning({ id: refreshTokens.id });

    const deletedSessionRows = await this.db
      .delete(telegramSessions)
      .where(lt(telegramSessions.expiresAt, params.now))
      .returning({ telegramChatId: telegramSessions.telegramChatId });

    const deletedUpdateRows = await this.db
      .delete(telegramProcessedUpdates)
      .where(lt(telegramProcessedUpdates.processedAt, params.processedUpdateCutoff))
      .returning({ updateId: telegramProcessedUpdates.updateId });

    const deletedRateLimitRows = await this.db
      .delete(rateLimitBuckets)
      .where(lt(rateLimitBuckets.resetAt, params.now))
      .returning({ key: rateLimitBuckets.key });

    return {
      deletedTokens: deletedLinkTokenRows.length,
      deletedRefreshTokens: deletedRefreshTokenRows.length,
      deletedSessions: deletedSessionRows.length,
      deletedUpdates: deletedUpdateRows.length,
      deletedRateLimits: deletedRateLimitRows.length,
    };
  }
}
