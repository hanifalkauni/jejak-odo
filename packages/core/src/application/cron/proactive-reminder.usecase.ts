import type { AlertStatus } from '@jejakodo/shared';
import type { MaintenanceItemRecord } from '../../domain/entities/maintenance.entity.js';
import type { UserRecord } from '../../domain/entities/user.entity.js';
import type { VehicleRecord } from '../../domain/entities/vehicle.entity.js';
import type {
  AlertItemSummary,
  AlertPayload,
  INotificationChannel,
} from '../../domain/ports/notification.port.js';
import type { IClock, IIdGenerator } from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';
import { MaintenanceEvaluator } from '../../domain/services/maintenance-evaluator.js';
import { formatIsoDateInTimezone } from '../vehicles/vehicle.usecase.js';

const SEVEN_DAYS_MS = 7 * 86_400_000;

const ALERT_STATUS_RANK: Readonly<Record<AlertStatus, number>> = {
  WARNING: 1,
  DUE: 2,
  OVERDUE: 3,
};

export function getLocalHourInTimezone(nowUtc: Date, timezone: string): number {
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      hour12: false,
    }).format(nowUtc);
    const parsed = Number.parseInt(formatted, 10);
    if (Number.isNaN(parsed)) return nowUtc.getUTCHours();
    return parsed === 24 ? 0 : parsed;
  } catch {
    return nowUtc.getUTCHours();
  }
}

export function shouldSendAlert(
  status: AlertStatus,
  lastNotifiedStatus: AlertStatus | null,
  lastNotifiedAt: Date | null,
  nowUtc: Date,
): boolean {
  if (lastNotifiedStatus === null) {
    return true;
  }

  if (ALERT_STATUS_RANK[status] > ALERT_STATUS_RANK[lastNotifiedStatus]) {
    return true;
  }

  if (
    status === 'OVERDUE' &&
    lastNotifiedAt !== null &&
    nowUtc.getTime() - lastNotifiedAt.getTime() >= SEVEN_DAYS_MS
  ) {
    return true;
  }

  return false;
}

function isAlertStatus(status: string): status is AlertStatus {
  return status === 'WARNING' || status === 'DUE' || status === 'OVERDUE';
}

export interface ProactiveReminderResult {
  readonly processedUsers: number;
  readonly notificationsSent: number;
  readonly failedDeliveries: number;
}

export interface ProactiveReminderUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly evaluator: MaintenanceEvaluator;
  readonly channel: INotificationChannel;
  readonly idGen: IIdGenerator;
  readonly clock: IClock;
}

interface PendingVehicleAlert {
  readonly user: UserRecord;
  readonly vehicle: VehicleRecord;
  readonly payload: AlertPayload;
  readonly items: ReadonlyArray<{
    readonly item: MaintenanceItemRecord;
    readonly status: AlertStatus;
  }>;
}

export class ProactiveReminderUseCase {
  constructor(private readonly deps: ProactiveReminderUseCaseDeps) {}

  async run(): Promise<ProactiveReminderResult> {
    const nowUtc = this.deps.clock.now();

    const linkedUsers = await this.deps.uow.runInTransaction((repos) =>
      repos.users.findAllWithTelegramLinked(),
    );

    const eligibleUsers = linkedUsers.filter(
      (user) =>
        this.deps.channel.canDeliverTo(user) &&
        getLocalHourInTimezone(nowUtc, user.timezone) === user.reminderHour,
    );

    let notificationsSent = 0;
    let failedDeliveries = 0;

    for (const user of eligibleUsers) {
      const pendingAlerts = await this.collectPendingAlertsForUser(user, nowUtc);

      for (const pending of pendingAlerts) {
        try {
          await this.deps.channel.send(pending.user, pending.payload);
        } catch (err) {
          failedDeliveries += 1;
          console.error('[ProactiveReminderUseCase] Gagal mengirim notifikasi', {
            userId: pending.user.id,
            vehicleId: pending.vehicle.id,
            error: err instanceof Error ? err.message : String(err),
          });
          continue;
        }

        await this.deps.uow.runInTransaction(
          async (repos) => {
            for (const entry of pending.items) {
              await repos.notifications.create({
                id: this.deps.idGen.generateUuidV7(),
                userId: pending.user.id,
                vehicleId: pending.vehicle.id,
                maintenanceItemId: entry.item.id,
                channel: 'TELEGRAM',
                statusSent: entry.status,
                sentAt: nowUtc,
              });
              await repos.maintenanceItems.updateItem(entry.item.id, {
                lastNotifiedStatus: entry.status,
                lastNotifiedAt: nowUtc,
                updatedAt: nowUtc,
              });
            }
          },
          { lockVehicleId: pending.vehicle.id },
        );

        notificationsSent += 1;
      }
    }

    return {
      processedUsers: eligibleUsers.length,
      notificationsSent,
      failedDeliveries,
    };
  }

  private async collectPendingAlertsForUser(
    user: UserRecord,
    nowUtc: Date,
  ): Promise<PendingVehicleAlert[]> {
    const todayDate = formatIsoDateInTimezone(nowUtc, user.timezone);

    return this.deps.uow.runInTransaction(async (repos) => {
      const vehicles = await repos.vehicles.findAllByUser(user.id, false);
      const pending: PendingVehicleAlert[] = [];

      for (const vehicle of vehicles) {
        const items = await repos.maintenanceItems.findItemsByVehicle(vehicle.id, false);
        const effectiveCurrentOdo = vehicle.currentOdometer + vehicle.odometerOffset;

        const evaluated = this.deps.evaluator.evaluateVehicleItems({
          items,
          effectiveCurrentOdo,
          todayDate,
          nowUtc,
        });

        const alertItems: Array<{ item: MaintenanceItemRecord; status: AlertStatus }> = [];
        const summaries: AlertItemSummary[] = [];

        for (const { item, evaluation } of evaluated) {
          if (evaluation.isSnoozed) continue;
          if (!isAlertStatus(evaluation.status)) continue;
          if (
            !shouldSendAlert(
              evaluation.status,
              item.lastNotifiedStatus,
              item.lastNotifiedAt,
              nowUtc,
            )
          ) {
            continue;
          }

          alertItems.push({ item, status: evaluation.status });
          summaries.push({
            maintenanceItemId: item.id,
            itemName: item.name,
            status: evaluation.status,
            kmRemaining: evaluation.kmRemaining,
            daysRemaining: evaluation.daysRemaining,
            nextDueOdo: item.nextDueOdo,
            nextDueDate: item.nextDueDate,
          });
        }

        if (summaries.length > 0) {
          pending.push({
            user,
            vehicle,
            items: alertItems,
            payload: {
              userId: user.id,
              vehicleId: vehicle.id,
              vehicleName: vehicle.name,
              items: summaries,
            },
          });
        }
      }

      return pending;
    });
  }
}
