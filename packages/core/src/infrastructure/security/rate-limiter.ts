import { sql } from 'drizzle-orm';
import type { IRateLimiter, RateLimitResult } from '../../domain/ports/rate-limiter.port.js';
import type { IClock } from '../../domain/ports/security.port.js';
import type { JejakOdoDb } from '../database/pg/client.js';
import { rateLimitBuckets } from '../database/pg/schema.js';

export class PostgresRateLimiter implements IRateLimiter {
  constructor(
    private readonly db: JejakOdoDb,
    private readonly clock: IClock,
  ) {}

  async consume(
    key: string,
    maxRequests: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    const now = this.clock.now();
    const nextResetAt = new Date(now.getTime() + windowSeconds * 1000);

    const rows = await this.db
      .insert(rateLimitBuckets)
      .values({
        key,
        count: 1,
        resetAt: nextResetAt,
      })
      .onConflictDoUpdate({
        target: rateLimitBuckets.key,
        set: {
          count: sql`CASE WHEN ${rateLimitBuckets.resetAt} <= ${now} THEN 1 ELSE ${rateLimitBuckets.count} + 1 END`,
          resetAt: sql`CASE WHEN ${rateLimitBuckets.resetAt} <= ${now} THEN ${nextResetAt} ELSE ${rateLimitBuckets.resetAt} END`,
        },
      })
      .returning({
        count: rateLimitBuckets.count,
        resetAt: rateLimitBuckets.resetAt,
      });

    const row = rows[0];
    const currentCount = row?.count ?? 1;
    const resetAt = row?.resetAt ?? nextResetAt;

    return {
      allowed: currentCount <= maxRequests,
      remaining: Math.max(0, maxRequests - currentCount),
      resetAt,
    };
  }
}
