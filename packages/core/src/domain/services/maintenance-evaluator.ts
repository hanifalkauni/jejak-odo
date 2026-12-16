import type { AlertStatus, HealthStatus } from '@jejakodo/shared';
import type { MaintenanceItemRecord } from '../entities/maintenance.entity.js';
import type { AlertItemSummary } from '../ports/notification.port.js';
import {
  HybridPolicy,
  STATUS_RANK,
  type IReminderPolicy,
  type ReminderEvaluationResult,
} from '../strategies/reminder-policy.strategy.js';

export interface EvaluatedMaintenanceItem {
  readonly item: MaintenanceItemRecord;
  readonly evaluation: ReminderEvaluationResult;
}

export class MaintenanceEvaluator {
  private readonly policy: IReminderPolicy;

  constructor(policy?: IReminderPolicy) {
    this.policy = policy ?? new HybridPolicy();
  }

  evaluateItem(params: {
    item: MaintenanceItemRecord;
    effectiveCurrentOdo: number;
    todayDate: string;
    nowUtc: Date;
    oilItemStatus?: HealthStatus;
  }): ReminderEvaluationResult {
    return this.policy.evaluate(params);
  }

  /**
   * Mengevaluasi seluruh item kendaraan, memastikan status Oli Mesin dihitung lebih dulu
   * agar item berbasis interval_oil_cycles (seperti Filter Oli) dapat membaca status Oli Mesin.
   */
  evaluateVehicleItems(params: {
    items: ReadonlyArray<MaintenanceItemRecord>;
    effectiveCurrentOdo: number;
    todayDate: string;
    nowUtc: Date;
  }): EvaluatedMaintenanceItem[] {
    const oilItem = params.items.find((i) => i.category === 'OIL' && i.isActive);
    const oilResult = oilItem
      ? this.evaluateItem({
          item: oilItem,
          effectiveCurrentOdo: params.effectiveCurrentOdo,
          todayDate: params.todayDate,
          nowUtc: params.nowUtc,
        })
      : undefined;

    return params.items.map((item) => {
      if (oilItem && item.id === oilItem.id && oilResult) {
        return { item, evaluation: oilResult };
      }

      const evaluation = this.evaluateItem({
        item,
        effectiveCurrentOdo: params.effectiveCurrentOdo,
        todayDate: params.todayDate,
        nowUtc: params.nowUtc,
        oilItemStatus: oilResult?.status,
      });

      return { item, evaluation };
    });
  }

  /**
   * Menyaring item yang layak ditampilkan pada Reactive Reminder (menghilangkan item yang di-snooze).
   */
  filterReactiveAlerts(evaluated: ReadonlyArray<EvaluatedMaintenanceItem>): AlertItemSummary[] {
    return evaluated
      .filter(
        ({ evaluation }) =>
          !evaluation.isSnoozed &&
          (evaluation.status === 'WARNING' ||
            evaluation.status === 'DUE' ||
            evaluation.status === 'OVERDUE'),
      )
      .sort((a, b) => STATUS_RANK[b.evaluation.status] - STATUS_RANK[a.evaluation.status])
      .map(({ item, evaluation }) => ({
        maintenanceItemId: item.id,
        itemName: item.name,
        status: evaluation.status as AlertStatus,
        kmRemaining: evaluation.kmRemaining,
        daysRemaining: evaluation.daysRemaining,
        nextDueOdo: item.nextDueOdo,
        nextDueDate: item.nextDueDate,
      }));
  }
}
