import type {
  INotificationRepository,
  NotificationLogRecord,
} from '../../../../domain/ports/repositories.port.js';
import { mapNotificationLogRow, type DbExecutor } from '../mappers.js';
import { notificationLogs } from '../schema.js';

export class PgNotificationRepository implements INotificationRepository {
  constructor(private readonly db: DbExecutor) {}

  async create(log: NotificationLogRecord): Promise<NotificationLogRecord> {
    const rows = await this.db
      .insert(notificationLogs)
      .values({
        id: log.id,
        userId: log.userId,
        vehicleId: log.vehicleId,
        maintenanceItemId: log.maintenanceItemId,
        channel: log.channel,
        statusSent: log.statusSent,
        sentAt: log.sentAt,
      })
      .returning();
    return mapNotificationLogRow(rows[0]!);
  }
}
