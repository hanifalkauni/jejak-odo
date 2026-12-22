import { AppError, ERROR_CODES, type FuelTrendRange } from '@jejakodo/shared';
import type { IClock } from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';
import { round2 } from '../../domain/strategies/fuel-calculation.strategy.js';
import { formatIsoDateInTimezone } from '../vehicles/vehicle.usecase.js';

export interface FuelTrendPointView {
  readonly logId: string;
  readonly loggedAt: string;
  readonly dateLabel: string;
  readonly odometer: number;
  readonly effectiveOdometer: number;
  readonly liters: number;
  readonly kmPerLiter: number;
  readonly costPerKm: number | null;
  readonly status: 'CALCULATED' | 'ESTIMATED';
}

export interface FuelTrendView {
  readonly range: FuelTrendRange;
  readonly points: FuelTrendPointView[];
  readonly summary: {
    readonly actualAvgKmpl: number | null;
    readonly actualMinKmpl: number | null;
    readonly actualMaxKmpl: number | null;
    readonly actualCount: number;
    readonly avgCostPerKm: number | null;
    readonly estimatedAvgKmpl: number | null;
    readonly estimatedCount: number;
  };
}

export interface MonthlyExpenseBucketView {
  readonly month: string;
  readonly fuelCost: number;
  readonly fuelLiters: number;
  readonly maintenanceCost: number;
  readonly totalCost: number;
}

export interface ExpensesAnalyticsView {
  readonly months: number;
  readonly monthly: MonthlyExpenseBucketView[];
  readonly tcoTotal: number;
  readonly tco: {
    readonly fuelCost: number;
    readonly maintenanceCost: number;
    readonly totalCost: number;
    readonly totalLiters: number;
    readonly totalTrackedDistanceKm: number;
    readonly costPerKm: number | null;
  };
}

export interface AnalyticsUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly clock: IClock;
}

function computeRangeCutoffMs(nowMs: number, range: FuelTrendRange): number | null {
  switch (range) {
    case '30d':
      return nowMs - 30 * 86_400_000;
    case '90d':
      return nowMs - 90 * 86_400_000;
    case '1y':
      return nowMs - 365 * 86_400_000;
    case 'all':
      return null;
  }
}

function generateMonthKeys(currentMonth: string, count: number): string[] {
  const [yearStr, monthStr] = currentMonth.split('-');
  let year = Number.parseInt(yearStr ?? '2026', 10);
  let month = Number.parseInt(monthStr ?? '1', 10); // 1..12

  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) {
    keys.push(`${year}-${String(month).padStart(2, '0')}`);
    month -= 1;
    if (month <= 0) {
      month = 12;
      year -= 1;
    }
  }
  return keys.reverse();
}

function averageNullable(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return round2(sum / values.length);
}

export class AnalyticsUseCase {
  constructor(private readonly deps: AnalyticsUseCaseDeps) {}

  async getFuelTrend(
    userId: string,
    vehicleId: string,
    range: FuelTrendRange,
  ): Promise<FuelTrendView> {
    const nowUtc = this.deps.clock.now();
    const cutoffMs = computeRangeCutoffMs(nowUtc.getTime(), range);

    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!vehicle) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      const fuelLogs = await repos.fuelLogs.findAllOrderedChronologically(vehicleId);
      const points: FuelTrendPointView[] = [];
      const actualKmplValues: number[] = [];
      const actualCostPerKmValues: number[] = [];
      const estimatedKmplValues: number[] = [];

      for (const log of fuelLogs) {
        if (log.kmPerLiter === null) continue;
        if (log.calculationStatus !== 'CALCULATED' && log.calculationStatus !== 'ESTIMATED') {
          continue;
        }
        if (cutoffMs !== null && log.loggedAt.getTime() < cutoffMs) {
          continue;
        }

        points.push({
          logId: log.id,
          loggedAt: log.loggedAt.toISOString(),
          dateLabel: formatIsoDateInTimezone(log.loggedAt, user.timezone),
          odometer: log.odometer,
          effectiveOdometer: log.effectiveOdometer,
          liters: log.liters,
          kmPerLiter: log.kmPerLiter,
          costPerKm: log.costPerKm,
          status: log.calculationStatus,
        });

        if (log.calculationStatus === 'CALCULATED') {
          actualKmplValues.push(log.kmPerLiter);
          if (log.costPerKm !== null) {
            actualCostPerKmValues.push(log.costPerKm);
          }
        } else {
          estimatedKmplValues.push(log.kmPerLiter);
        }
      }

      const actualMinKmpl =
        actualKmplValues.length > 0 ? round2(Math.min(...actualKmplValues)) : null;
      const actualMaxKmpl =
        actualKmplValues.length > 0 ? round2(Math.max(...actualKmplValues)) : null;
      const avgCostPerKm =
        actualCostPerKmValues.length > 0
          ? Math.round(
              actualCostPerKmValues.reduce((acc, v) => acc + v, 0) / actualCostPerKmValues.length,
            )
          : null;

      return {
        range,
        points,
        summary: {
          actualAvgKmpl: averageNullable(actualKmplValues),
          actualMinKmpl,
          actualMaxKmpl,
          actualCount: actualKmplValues.length,
          avgCostPerKm,
          estimatedAvgKmpl: averageNullable(estimatedKmplValues),
          estimatedCount: estimatedKmplValues.length,
        },
      };
    });
  }

  async getExpenses(
    userId: string,
    vehicleId: string,
    months: number,
  ): Promise<ExpensesAnalyticsView> {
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

      const [fuelLogs, maintLogs, sessions] = await Promise.all([
        repos.fuelLogs.findAllOrderedChronologically(vehicleId),
        repos.maintenanceItems.findLogsByVehicle(vehicleId),
        repos.maintenanceItems.findSessionsByVehicle(vehicleId),
      ]);

      const currentMonth = formatIsoDateInTimezone(nowUtc, user.timezone).slice(0, 7);
      const monthKeys = generateMonthKeys(currentMonth, months);
      const buckets = new Map<
        string,
        { fuelCost: number; fuelLiters: number; maintenanceCost: number }
      >();
      for (const key of monthKeys) {
        buckets.set(key, { fuelCost: 0, fuelLiters: 0, maintenanceCost: 0 });
      }

      let tcoFuelCost = 0;
      let tcoTotalLiters = 0;
      let tcoMaintenanceCost = 0;

      for (const log of fuelLogs) {
        const cost = log.totalCost ?? 0;
        tcoFuelCost += cost;
        tcoTotalLiters += log.liters;

        const key = formatIsoDateInTimezone(log.loggedAt, user.timezone).slice(0, 7);
        const bucket = buckets.get(key);
        if (bucket) {
          bucket.fuelCost += cost;
          bucket.fuelLiters += log.liters;
        }
      }

      for (const log of maintLogs) {
        const cost = log.cost ?? 0;
        tcoMaintenanceCost += cost;

        const key = formatIsoDateInTimezone(log.servicedAt, user.timezone).slice(0, 7);
        const bucket = buckets.get(key);
        if (bucket) {
          bucket.maintenanceCost += cost;
        }
      }

      for (const session of sessions) {
        tcoMaintenanceCost += session.laborCost;

        const key = formatIsoDateInTimezone(session.servicedAt, user.timezone).slice(0, 7);
        const bucket = buckets.get(key);
        if (bucket) {
          bucket.maintenanceCost += session.laborCost;
        }
      }

      const monthly: MonthlyExpenseBucketView[] = monthKeys.map((month) => {
        const bucket = buckets.get(month)!;
        return {
          month,
          fuelCost: bucket.fuelCost,
          fuelLiters: round2(bucket.fuelLiters),
          maintenanceCost: bucket.maintenanceCost,
          totalCost: bucket.fuelCost + bucket.maintenanceCost,
        };
      });

      const tcoTotal = tcoFuelCost + tcoMaintenanceCost;
      const effectiveCurrentOdo = vehicle.currentOdometer + vehicle.odometerOffset;
      const totalTrackedDistanceKm = Math.max(0, effectiveCurrentOdo - vehicle.initialOdometer);
      const costPerKm =
        totalTrackedDistanceKm > 0 ? Math.round(tcoTotal / totalTrackedDistanceKm) : null;

      return {
        months,
        monthly,
        tcoTotal,
        tco: {
          fuelCost: tcoFuelCost,
          maintenanceCost: tcoMaintenanceCost,
          totalCost: tcoTotal,
          totalLiters: round2(tcoTotalLiters),
          totalTrackedDistanceKm,
          costPerKm,
        },
      };
    });
  }
}
