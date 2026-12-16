import type { AlertStatus } from '@jejakodo/shared';
import type { UserRecord } from '../entities/user.entity.js';

export interface AlertItemSummary {
  readonly maintenanceItemId: string;
  readonly itemName: string;
  readonly status: AlertStatus;
  readonly kmRemaining: number | null;
  readonly daysRemaining: number | null;
  readonly nextDueOdo: number | null;
  readonly nextDueDate: string | null;
}

export interface AlertPayload {
  readonly userId: string;
  readonly vehicleId: string;
  readonly vehicleName: string;
  readonly items: ReadonlyArray<AlertItemSummary>;
}

export interface INotificationChannel {
  readonly channelName: 'TELEGRAM' | 'WEB' | 'EMAIL';
  canDeliverTo(user: UserRecord): boolean;
  send(user: UserRecord, payload: AlertPayload): Promise<void>;
}
