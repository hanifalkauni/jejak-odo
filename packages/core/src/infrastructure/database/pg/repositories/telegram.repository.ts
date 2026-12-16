import { eq } from 'drizzle-orm';
import type {
  ITelegramRepository,
  TelegramSessionRecord,
} from '../../../../domain/ports/repositories.port.js';
import { mapTelegramSessionRow, type DbExecutor } from '../mappers.js';
import { telegramProcessedUpdates, telegramSessions } from '../schema.js';

export class PgTelegramRepository implements ITelegramRepository {
  constructor(private readonly db: DbExecutor) {}

  async hasProcessedUpdate(updateId: number): Promise<boolean> {
    const rows = await this.db
      .select({ updateId: telegramProcessedUpdates.updateId })
      .from(telegramProcessedUpdates)
      .where(eq(telegramProcessedUpdates.updateId, updateId))
      .limit(1);
    return rows.length > 0;
  }

  async markProcessedUpdate(updateId: number, processedAt: Date): Promise<boolean> {
    const rows = await this.db
      .insert(telegramProcessedUpdates)
      .values({ updateId, processedAt })
      .onConflictDoNothing()
      .returning({ updateId: telegramProcessedUpdates.updateId });
    return rows.length > 0;
  }

  async getSession(chatId: number): Promise<TelegramSessionRecord | null> {
    const rows = await this.db
      .select()
      .from(telegramSessions)
      .where(eq(telegramSessions.telegramChatId, chatId))
      .limit(1);
    return rows[0] ? mapTelegramSessionRow(rows[0]) : null;
  }

  async upsertSession(session: TelegramSessionRecord): Promise<void> {
    await this.db
      .insert(telegramSessions)
      .values({
        telegramChatId: session.telegramChatId,
        userId: session.userId,
        flowType: session.flowType,
        step: session.step,
        payloadJson: session.payloadJson,
        expiresAt: session.expiresAt,
        updatedAt: session.updatedAt,
      })
      .onConflictDoUpdate({
        target: telegramSessions.telegramChatId,
        set: {
          userId: session.userId,
          flowType: session.flowType,
          step: session.step,
          payloadJson: session.payloadJson,
          expiresAt: session.expiresAt,
          updatedAt: session.updatedAt,
        },
      });
  }

  async deleteSession(chatId: number): Promise<void> {
    await this.db
      .delete(telegramSessions)
      .where(eq(telegramSessions.telegramChatId, chatId));
  }

  async deleteSessionByUserId(userId: string): Promise<void> {
    await this.db.delete(telegramSessions).where(eq(telegramSessions.userId, userId));
  }
}
