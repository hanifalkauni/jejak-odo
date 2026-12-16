import type { HealthStatus } from '@jejakodo/shared';
import type { MaintenanceItemRecord } from '../entities/maintenance.entity.js';

export interface ReminderEvaluationInput {
  readonly item: MaintenanceItemRecord;
  readonly effectiveCurrentOdo: number;
  readonly todayDate: string; // YYYY-MM-DD (sesuai timezone user)
  readonly nowUtc: Date;
  readonly oilItemStatus?: HealthStatus;
}

export interface ReminderEvaluationResult {
  readonly status: HealthStatus;
  readonly kmRemaining: number | null;
  readonly daysRemaining: number | null;
  readonly isSnoozed: boolean;
}

export interface IReminderPolicy {
  supports(item: MaintenanceItemRecord): boolean;
  evaluate(input: ReminderEvaluationInput): ReminderEvaluationResult;
}

export const STATUS_RANK: Record<HealthStatus, number> = {
  UNINITIALIZED: 0,
  OK: 1,
  WARNING: 2,
  DUE: 3,
  OVERDUE: 4,
};

export function maxHealthStatus(a: HealthStatus, b: HealthStatus): HealthStatus {
  return STATUS_RANK[a] >= STATUS_RANK[b] ? a : b;
}

/**
 * Selisih hari kalender (targetDate - fromDate) dalam hari bulat.
 * Positif berarti belum jatuh tempo, negatif berarti sudah lewat.
 */
export function diffCalendarDays(fromDateStr: string, targetDateStr: string): number {
  const fromUtcMs = Date.parse(`${fromDateStr}T00:00:00.000Z`);
  const targetUtcMs = Date.parse(`${targetDateStr}T00:00:00.000Z`);
  const msPerDay = 86_400_000;
  return Math.round((targetUtcMs - fromUtcMs) / msPerDay);
}

export function isItemSnoozed(item: MaintenanceItemRecord, nowUtc: Date): boolean {
  return item.snoozedUntil !== null && nowUtc.getTime() < item.snoozedUntil.getTime();
}

export class DistancePolicy implements IReminderPolicy {
  supports(item: MaintenanceItemRecord): boolean {
    return item.intervalKm !== null && item.nextDueOdo !== null;
  }

  evaluate(input: ReminderEvaluationInput): ReminderEvaluationResult {
    const { item, effectiveCurrentOdo, nowUtc } = input;
    const snoozed = isItemSnoozed(item, nowUtc);

    if (item.intervalKm === null || item.nextDueOdo === null) {
      return { status: 'OK', kmRemaining: null, daysRemaining: null, isSnoozed: snoozed };
    }

    const kmRemaining = item.nextDueOdo - effectiveCurrentOdo;
    const graceKm = Math.min(100, Math.floor(item.intervalKm * 0.1));
    const defaultWarnKm =
      item.category === 'OIL'
        ? Math.max(Math.round(item.intervalKm * 0.15), 250)
        : Math.round(item.intervalKm * 0.15);
    const warningKm = item.warningKmOverride ?? defaultWarnKm;

    let status: HealthStatus = 'OK';
    if (kmRemaining < -graceKm) {
      status = 'OVERDUE';
    } else if (kmRemaining <= 0) {
      status = 'DUE';
    } else if (kmRemaining <= warningKm) {
      status = 'WARNING';
    }

    return { status, kmRemaining, daysRemaining: null, isSnoozed: snoozed };
  }
}

export class TimePolicy implements IReminderPolicy {
  supports(item: MaintenanceItemRecord): boolean {
    return item.intervalMonths !== null && item.nextDueDate !== null;
  }

  evaluate(input: ReminderEvaluationInput): ReminderEvaluationResult {
    const { item, todayDate, nowUtc } = input;
    const snoozed = isItemSnoozed(item, nowUtc);

    if (item.intervalMonths === null || item.nextDueDate === null) {
      return { status: 'OK', kmRemaining: null, daysRemaining: null, isSnoozed: snoozed };
    }

    const daysRemaining = diffCalendarDays(todayDate, item.nextDueDate);
    const warningDays = item.warningDaysOverride ?? 14;

    let status: HealthStatus = 'OK';
    if (daysRemaining < -3) {
      status = 'OVERDUE';
    } else if (daysRemaining <= 0) {
      status = 'DUE';
    } else if (daysRemaining <= warningDays) {
      status = 'WARNING';
    }

    return { status, kmRemaining: null, daysRemaining, isSnoozed: snoozed };
  }
}

export class OilCyclePolicy implements IReminderPolicy {
  supports(item: MaintenanceItemRecord): boolean {
    return item.intervalOilCycles !== null;
  }

  evaluate(input: ReminderEvaluationInput): ReminderEvaluationResult {
    const { item, nowUtc, oilItemStatus } = input;
    const snoozed = isItemSnoozed(item, nowUtc);

    if (item.intervalOilCycles === null) {
      return { status: 'OK', kmRemaining: null, daysRemaining: null, isSnoozed: snoozed };
    }

    let status: HealthStatus = 'OK';
    if (item.oilCyclesSinceLast > item.intervalOilCycles) {
      status = 'OVERDUE';
    } else if (item.oilCyclesSinceLast === item.intervalOilCycles) {
      status = 'DUE';
    } else if (
      item.oilCyclesSinceLast === item.intervalOilCycles - 1 &&
      oilItemStatus !== undefined &&
      STATUS_RANK[oilItemStatus] >= STATUS_RANK.WARNING
    ) {
      status = 'WARNING';
    }

    return { status, kmRemaining: null, daysRemaining: null, isSnoozed: snoozed };
  }
}

export class HybridPolicy implements IReminderPolicy {
  private readonly distancePolicy = new DistancePolicy();
  private readonly timePolicy = new TimePolicy();
  private readonly oilCyclePolicy = new OilCyclePolicy();

  supports(_item: MaintenanceItemRecord): boolean {
    return true;
  }

  evaluate(input: ReminderEvaluationInput): ReminderEvaluationResult {
    const { item, nowUtc } = input;
    const snoozed = isItemSnoozed(item, nowUtc);

    if (!item.isActive || (item.lastServiceOdo === null && item.lastServiceDate === null)) {
      return {
        status: 'UNINITIALIZED',
        kmRemaining: null,
        daysRemaining: null,
        isSnoozed: snoozed,
      };
    }

    let worstStatus: HealthStatus = 'OK';
    let kmRemaining: number | null = null;
    let daysRemaining: number | null = null;

    if (this.distancePolicy.supports(item)) {
      const distRes = this.distancePolicy.evaluate(input);
      kmRemaining = distRes.kmRemaining;
      worstStatus = maxHealthStatus(worstStatus, distRes.status);
    }

    if (this.timePolicy.supports(item)) {
      const timeRes = this.timePolicy.evaluate(input);
      daysRemaining = timeRes.daysRemaining;
      worstStatus = maxHealthStatus(worstStatus, timeRes.status);
    }

    if (this.oilCyclePolicy.supports(item)) {
      const cycleRes = this.oilCyclePolicy.evaluate(input);
      worstStatus = maxHealthStatus(worstStatus, cycleRes.status);
    }

    return {
      status: worstStatus,
      kmRemaining,
      daysRemaining,
      isSnoozed: snoozed,
    };
  }
}
