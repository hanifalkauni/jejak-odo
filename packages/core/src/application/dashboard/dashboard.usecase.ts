import { AppError, ERROR_CODES, type HealthStatus } from '@jejakodo/shared';
import type { IClock } from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';
import { MaintenanceEvaluator } from '../../domain/services/maintenance-evaluator.js';
import { round2 } from '../../domain/strategies/fuel-calculation.strategy.js';
import { STATUS_RANK } from '../../domain/strategies/reminder-policy.strategy.js';
import { formatIsoDateInTimezone } from '../vehicles/vehicle.usecase.js';

export interface DashboardMaintenanceSummaryItem {
  readonly maintenanceItemId: string;
  readonly name: string;
  readonly category: string;
  readonly status: HealthStatus;
  readonly kmRemaining: number | null;
  readonly daysRemaining: number | null;
  readonly nextDueOdo: number | null;
  readonly nextDueDate: string | null;
  readonly isSnoozed: boolean;
}

export interface DashboardView {
  readonly vehicle: {
    readonly id: string;
    readonly name: string;
    readonly brand: string;
    readonly model: string;
    readonly currentOdometer: number;
    readonly effectiveCurrentOdo: number;
  };
  readonly fuelMetrics: {
    readonly actual: {
      readonly overallAvgKmpl: number | null;
      readonly last30DaysAvgKmpl: number | null;
      readonly lastFillKmpl: number | null;
      readonly avgCostPerKm: number | null;
    };
    readonly estimated: {
      readonly overallAvgKmpl: number | null;
    };
  };
  readonly monthlySummary: {
    readonly month: string;
    readonly totalFuelLiters: number;
    readonly totalFuelCost: number;
    readonly totalMaintenanceCost: number;
    readonly totalSpend: number;
  };
  readonly topMaintenanceAlerts: DashboardMaintenanceSummaryItem[];
}

export interface DashboardUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly evaluator: MaintenanceEvaluator;
  readonly clock: IClock;
}

function averageNullable(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return round2(sum / values.length);
}

export class DashboardUseCase {
  constructor(private readonly deps: DashboardUseCaseDeps) {}

  async getDashboard(userId: string, vehicleId: string): Promise<DashboardView> {
    const nowUtc = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!vehicle) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      const [fuelLogs, maintLogs, sessions, items] = await Promise.all([
        repos.fuelLogs.findAllOrderedChronologically(vehicleId),
        repos.maintenanceItems.findLogsByVehicle(vehicleId),
        repos.maintenanceItems.findSessionsByVehicle(vehicleId),
        repos.maintenanceItems.findItemsByVehicle(vehicleId, false),
      ]);

      const thirtyDaysAgoMs = nowUtc.getTime() - 30 * 86_400_000;

      const actualLogs = fuelLogs.filter(
        (l) => l.calculationStatus === 'CALCULATED' && l.kmPerLiter !== null,
      );
      const estimatedLogs = fuelLogs.filter(
        (l) => l.calculationStatus === 'ESTIMATED' && l.kmPerLiter !== null,
      );

      const overallAvgKmpl = averageNullable(actualLogs.map((l) => l.kmPerLiter!));
      const last30DaysAvgKmpl = averageNullable(
        actualLogs
          .filter((l) => l.loggedAt.getTime() >= thirtyDaysAgoMs)
          .map((l) => l.kmPerLiter!),
      );
      const lastFillKmpl =
        actualLogs.length > 0 ? actualLogs[actualLogs.length - 1]!.kmPerLiter : null;

      const costPerKmValues = actualLogs
        .filter((l) => l.costPerKm !== null)
        .map((l) => l.costPerKm!);
      const avgCostPerKm =
        costPerKmValues.length > 0
          ? Math.round(costPerKmValues.reduce((a, b) => a + b, 0) / costPerKmValues.length)
          : null;

      const estimatedAvgKmpl = averageNullable(estimatedLogs.map((l) => l.kmPerLiter!));

      const todayDate = formatIsoDateInTimezone(nowUtc, user.timezone);
      const currentMonth = todayDate.slice(0, 7); // YYYY-MM

      let totalFuelLiters = 0;
      let totalFuelCost = 0;
      for (const l of fuelLogs) {
        const logMonth = formatIsoDateInTimezone(l.loggedAt, user.timezone).slice(0, 7);
        if (logMonth === currentMonth) {
          totalFuelLiters += l.liters;
          totalFuelCost += l.totalCost ?? 0;
        }
      }

      let totalMaintenanceCost = 0;
      for (const m of maintLogs) {
        const mMonth = formatIsoDateInTimezone(m.servicedAt, user.timezone).slice(0, 7);
        if (mMonth === currentMonth) {
          totalMaintenanceCost += m.cost ?? 0;
        }
      }
      for (const s of sessions) {
        const sMonth = formatIsoDateInTimezone(s.servicedAt, user.timezone).slice(0, 7);
        if (sMonth === currentMonth) {
          totalMaintenanceCost += s.laborCost;
        }
      }

      const effectiveCurrentOdo = vehicle.currentOdometer + vehicle.odometerOffset;
      const evaluated = this.deps.evaluator.evaluateVehicleItems({
        items,
        effectiveCurrentOdo,
        todayDate,
        nowUtc,
      });

      const topMaintenanceAlerts = evaluated
        .filter(({ evaluation }) => evaluation.status !== 'UNINITIALIZED')
        .sort((a, b) => {
          const rankDiff = STATUS_RANK[b.evaluation.status] - STATUS_RANK[a.evaluation.status];
          if (rankDiff !== 0) return rankDiff;
          const aKm = a.evaluation.kmRemaining ?? Number.MAX_SAFE_INTEGER;
          const bKm = b.evaluation.kmRemaining ?? Number.MAX_SAFE_INTEGER;
          return aKm - bKm;
        })
        .slice(0, 5)
        .map(({ item, evaluation }) => ({
          maintenanceItemId: item.id,
          name: item.name,
          category: item.category,
          status: evaluation.status,
          kmRemaining: evaluation.kmRemaining,
          daysRemaining: evaluation.daysRemaining,
          nextDueOdo: item.nextDueOdo,
          nextDueDate: item.nextDueDate,
          isSnoozed: evaluation.isSnoozed,
        }));

      return {
        vehicle: {
          id: vehicle.id,
          name: vehicle.name,
          brand: vehicle.brand,
          model: vehicle.model,
          currentOdometer: vehicle.currentOdometer,
          effectiveCurrentOdo,
        },
        fuelMetrics: {
          actual: {
            overallAvgKmpl,
            last30DaysAvgKmpl,
            lastFillKmpl,
            avgCostPerKm,
          },
          estimated: {
            overallAvgKmpl: estimatedAvgKmpl,
          },
        },
        monthlySummary: {
          month: currentMonth,
          totalFuelLiters: round2(totalFuelLiters),
          totalFuelCost,
          totalMaintenanceCost,
          totalSpend: totalFuelCost + totalMaintenanceCost,
        },
        topMaintenanceAlerts,
      };
    });
  }
}
