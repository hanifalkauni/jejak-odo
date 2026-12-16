import {
  AppError,
  ERROR_CODES,
  type CreateFuelLogInput,
  type FuelLogQueryInput,
  type LogSource,
  type UpdateFuelLogInput,
} from '@jejakodo/shared';
import type { FuelLogRecord } from '../../domain/entities/fuel-log.entity.js';
import type { IDomainEventBus } from '../../domain/events/domain-events.js';
import type { AlertItemSummary } from '../../domain/ports/notification.port.js';
import type { IClock, IIdGenerator } from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';
import { FuelChainRecalculator } from '../../domain/services/fuel-chain-recalculator.js';
import { MaintenanceEvaluator } from '../../domain/services/maintenance-evaluator.js';
import { OdometerTracker } from '../../domain/services/odometer-tracker.js';
import { round2 } from '../../domain/strategies/fuel-calculation.strategy.js';
import { formatIsoDateInTimezone } from '../vehicles/vehicle.usecase.js';

export type FuelLogWarning = 'CONSUMPTION_ANOMALY';

export interface FuelLogView {
  readonly id: string;
  readonly vehicleId: string;
  readonly odometer: number;
  readonly effectiveOdometer: number;
  readonly liters: number;
  readonly totalCost: number | null;
  readonly pricePerLiter: number | null;
  readonly fuelType: string | null;
  readonly isFull: boolean;
  readonly isReserveMarker: boolean;
  readonly missedPrevious: boolean;
  readonly calculationStatus: FuelLogRecord['calculationStatus'];
  readonly kmPerLiter: number | null;
  readonly costPerKm: number | null;
  readonly resolvedByLogId: string | null;
  readonly source: FuelLogRecord['source'];
  readonly notes: string | null;
  readonly loggedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface RecordFuelLogResult {
  readonly fuelLog: FuelLogView;
  readonly distanceTraveled: number | null;
  readonly warnings: FuelLogWarning[];
  readonly reactiveReminders: AlertItemSummary[];
}

export interface FuelLogUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly eventBus: IDomainEventBus;
  readonly recalculator: FuelChainRecalculator;
  readonly odometerTracker: OdometerTracker;
  readonly evaluator: MaintenanceEvaluator;
  readonly idGen: IIdGenerator;
  readonly clock: IClock;
  readonly enableReserveStrategy?: boolean;
}

function toFuelLogView(log: FuelLogRecord): FuelLogView {
  return {
    id: log.id,
    vehicleId: log.vehicleId,
    odometer: log.odometer,
    effectiveOdometer: log.effectiveOdometer,
    liters: log.liters,
    totalCost: log.totalCost,
    pricePerLiter: log.pricePerLiter,
    fuelType: log.fuelType,
    isFull: log.isFull,
    isReserveMarker: log.isReserveMarker,
    missedPrevious: log.missedPrevious,
    calculationStatus: log.calculationStatus,
    kmPerLiter: log.kmPerLiter,
    costPerKm: log.costPerKm,
    resolvedByLogId: log.resolvedByLogId,
    source: log.source,
    notes: log.notes,
    loggedAt: log.loggedAt.toISOString(),
    createdAt: log.createdAt.toISOString(),
    updatedAt: log.updatedAt.toISOString(),
  };
}

function findMonotonicBounds(
  orderedExisting: ReadonlyArray<FuelLogRecord>,
  loggedAt: Date,
): { prevEffectiveOdo: number | null; nextEffectiveOdo: number | null } {
  const targetMs = loggedAt.getTime();
  let prevEffectiveOdo: number | null = null;
  let nextEffectiveOdo: number | null = null;

  for (const existing of orderedExisting) {
    const ms = existing.loggedAt.getTime();
    if (ms < targetMs) {
      prevEffectiveOdo = existing.effectiveOdometer;
    } else if (ms > targetMs && nextEffectiveOdo === null) {
      nextEffectiveOdo = existing.effectiveOdometer;
      break;
    }
  }

  return { prevEffectiveOdo, nextEffectiveOdo };
}

function parseDateRangeBound(raw: string | undefined, endOfDay: boolean): Date | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const suffix = endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
    const d = new Date(`${trimmed}${suffix}`);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export class FuelLogUseCase {
  constructor(private readonly deps: FuelLogUseCaseDeps) {}

  async listFuelLogs(
    userId: string,
    vehicleId: string,
    query: FuelLogQueryInput,
  ): Promise<{
    items: FuelLogView[];
    meta: { page: number; limit: number; total: number };
  }> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!vehicle) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      const fromDate = parseDateRangeBound(query.from, false);
      const toDate = parseDateRangeBound(query.to, true);

      const result = await repos.fuelLogs.findPaginatedByVehicle(vehicleId, {
        page: query.page,
        limit: query.limit,
        from: fromDate,
        to: toDate,
        status: query.status,
      });

      return {
        items: result.items.map(toFuelLogView),
        meta: {
          page: query.page,
          limit: query.limit,
          total: result.total,
        },
      };
    });
  }

  async recordFuelLog(
    userId: string,
    vehicleId: string,
    input: CreateFuelLogInput,
    source: LogSource = 'WEB',
  ): Promise<RecordFuelLogResult> {
    const now = this.deps.clock.now();
    const loggedAt = input.loggedAt ? new Date(input.loggedAt) : now;
    const enableReserveStrategy = this.deps.enableReserveStrategy ?? false;

    const txResult = await this.deps.uow.runInTransaction(
      async (repos) => {
        const user = await repos.users.findById(userId);
        if (!user) {
          throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
        }

        const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
        if (!vehicle) {
          throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
        }

        const liters =
          input.liters !== null && input.liters !== undefined
            ? round2(input.liters)
            : round2(input.totalCost! / input.pricePerLiter!);

        if (liters <= 0) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            400,
            'Jumlah liter harus lebih besar dari 0.',
          );
        }

        if (liters > vehicle.tankCapacity && !input.confirmWarnings) {
          throw new AppError(
            ERROR_CODES.TANK_CAPACITY_WARNING,
            422,
            `Input liter (${liters} L) melebihi kapasitas tangki (${vehicle.tankCapacity} L). Konfirmasi untuk tetap menyimpan.`,
            {
              liters,
              tankCapacity: vehicle.tankCapacity,
              requiresConfirmation: true,
            },
          );
        }

        let totalCost = input.totalCost ?? null;
        let pricePerLiter = input.pricePerLiter ?? null;
        if (totalCost === null && pricePerLiter !== null) {
          totalCost = Math.round(liters * pricePerLiter);
        } else if (pricePerLiter === null && totalCost !== null && totalCost > 0) {
          pricePerLiter = Math.round(totalCost / liters);
        }

        const resets = await repos.odometerResets.findAllByVehicle(vehicleId);
        const effectiveOdometer = this.deps.odometerTracker.computeEffectiveOdometer(
          input.odometer,
          loggedAt,
          resets,
        );

        const existingLogs = await repos.fuelLogs.findAllOrderedChronologically(vehicleId);
        const bounds = findMonotonicBounds(existingLogs, loggedAt);
        this.deps.odometerTracker.validateMonotonic({
          effectiveOdometer,
          previousEffectiveOdo: bounds.prevEffectiveOdo,
          nextEffectiveOdo: bounds.nextEffectiveOdo,
        });

        const newLog: FuelLogRecord = {
          id: this.deps.idGen.generateUuidV7(),
          vehicleId,
          odometer: input.odometer,
          effectiveOdometer,
          liters,
          totalCost,
          pricePerLiter,
          fuelType: input.fuelType ?? null,
          isFull: input.isFull,
          isReserveMarker: input.isReserveMarker,
          missedPrevious: input.missedPrevious,
          calculationStatus: 'ACCUMULATING',
          kmPerLiter: null,
          costPerKm: null,
          resolvedByLogId: null,
          source,
          notes: input.notes ?? null,
          loggedAt,
          createdAt: now,
          updatedAt: now,
        };

        await repos.fuelLogs.create(newLog);

        const recalc = this.deps.recalculator.recalculate([...existingLogs, newLog], {
          enableReserveStrategy,
          anomalyMinKmpl: user.anomalyMinKmpl,
          anomalyMaxKmpl: user.anomalyMaxKmpl,
        });

        if (recalc.updates.length > 0) {
          await repos.fuelLogs.updateMany(recalc.updates);
        }

        const [maxFuelOdo, maxMaintOdo, maxResetOdo] = await Promise.all([
          repos.fuelLogs.getMaxEffectiveOdometer(vehicleId),
          repos.maintenanceItems.getMaxEffectiveOdometer(vehicleId),
          repos.odometerResets.getMaxEffectiveOdometer(vehicleId),
        ]);

        const synced = this.deps.odometerTracker.computeSyncedCurrentOdometer({
          initialOdometer: vehicle.initialOdometer,
          odometerOffset: vehicle.odometerOffset,
          maxFuelEffectiveOdo: maxFuelOdo,
          maxMaintEffectiveOdo: maxMaintOdo,
          maxResetEffectiveOdo: maxResetOdo,
        });

        await repos.vehicles.updateCurrentOdometer(vehicleId, synced.displayCurrentOdo);

        const items = await repos.maintenanceItems.findItemsByVehicle(vehicleId, false);
        const todayDate = formatIsoDateInTimezone(now, user.timezone);
        const evaluated = this.deps.evaluator.evaluateVehicleItems({
          items,
          effectiveCurrentOdo: synced.effectiveCurrentOdo,
          todayDate,
          nowUtc: now,
        });
        const reactiveReminders = this.deps.evaluator.filterReactiveAlerts(evaluated);

        const finalIdx = recalc.orderedLogs.findIndex((l) => l.id === newLog.id);
        const finalLog = (finalIdx >= 0 ? recalc.orderedLogs[finalIdx] : undefined) ?? newLog;
        const prevLog = finalIdx > 0 ? recalc.orderedLogs[finalIdx - 1] : undefined;
        const distanceTraveled = prevLog
          ? finalLog.effectiveOdometer - prevLog.effectiveOdometer
          : null;

        const warnings: FuelLogWarning[] = recalc.anomalyLogIds.includes(newLog.id)
          ? ['CONSUMPTION_ANOMALY']
          : [];

        return {
          fuelLog: toFuelLogView(finalLog),
          distanceTraveled,
          warnings,
          reactiveReminders,
        };
      },
      { lockVehicleId: vehicleId },
    );

    await this.deps.eventBus.publish({
      type: 'FuelLogRecorded',
      vehicleId,
      fuelLogId: txResult.fuelLog.id,
      userId,
    });

    return txResult;
  }

  async updateFuelLog(
    userId: string,
    vehicleId: string,
    logId: string,
    input: UpdateFuelLogInput,
  ): Promise<RecordFuelLogResult> {
    const now = this.deps.clock.now();
    const enableReserveStrategy = this.deps.enableReserveStrategy ?? false;

    const txResult = await this.deps.uow.runInTransaction(
      async (repos) => {
        const user = await repos.users.findById(userId);
        if (!user) {
          throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
        }

        const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
        if (!vehicle) {
          throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
        }

        const existing = await repos.fuelLogs.findById(logId);
        if (!existing || existing.vehicleId !== vehicleId) {
          throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 404, 'Log BBM tidak ditemukan.');
        }

        const nextLiters = input.liters !== undefined ? round2(input.liters) : existing.liters;
        if (nextLiters > vehicle.tankCapacity && !input.confirmWarnings) {
          throw new AppError(
            ERROR_CODES.TANK_CAPACITY_WARNING,
            422,
            `Input liter (${nextLiters} L) melebihi kapasitas tangki (${vehicle.tankCapacity} L). Konfirmasi untuk tetap menyimpan.`,
            {
              liters: nextLiters,
              tankCapacity: vehicle.tankCapacity,
              requiresConfirmation: true,
            },
          );
        }

        const nextLoggedAt = input.loggedAt ? new Date(input.loggedAt) : existing.loggedAt;
        const nextDisplayOdo = input.odometer ?? existing.odometer;
        const resets = await repos.odometerResets.findAllByVehicle(vehicleId);
        const nextEffectiveOdo =
          input.odometer !== undefined || input.loggedAt !== undefined
            ? this.deps.odometerTracker.computeEffectiveOdometer(nextDisplayOdo, nextLoggedAt, resets)
            : existing.effectiveOdometer;

        const allLogs = await repos.fuelLogs.findAllOrderedChronologically(vehicleId);
        const otherLogs = allLogs.filter((l) => l.id !== logId);
        const bounds = findMonotonicBounds(otherLogs, nextLoggedAt);

        this.deps.odometerTracker.validateMonotonic({
          effectiveOdometer: nextEffectiveOdo,
          previousEffectiveOdo: bounds.prevEffectiveOdo,
          nextEffectiveOdo: bounds.nextEffectiveOdo,
        });

        let nextTotalCost =
          input.totalCost !== undefined ? input.totalCost : existing.totalCost;
        let nextPricePerLiter =
          input.pricePerLiter !== undefined ? input.pricePerLiter : existing.pricePerLiter;

        if (input.pricePerLiter === undefined) {
          if (nextTotalCost !== null && nextTotalCost > 0) {
            nextPricePerLiter = Math.round(nextTotalCost / nextLiters);
          } else if (nextTotalCost === null) {
            nextPricePerLiter = null;
          }
        } else if (input.totalCost === undefined && nextPricePerLiter !== null) {
          nextTotalCost = Math.round(nextLiters * nextPricePerLiter);
        }

        const updatedLog = await repos.fuelLogs.update(logId, {
          odometer: nextDisplayOdo,
          effectiveOdometer: nextEffectiveOdo,
          liters: nextLiters,
          totalCost: nextTotalCost,
          pricePerLiter: nextPricePerLiter,
          fuelType: input.fuelType !== undefined ? input.fuelType : existing.fuelType,
          isFull: input.isFull !== undefined ? input.isFull : existing.isFull,
          isReserveMarker:
            input.isReserveMarker !== undefined
              ? input.isReserveMarker
              : existing.isReserveMarker,
          missedPrevious:
            input.missedPrevious !== undefined ? input.missedPrevious : existing.missedPrevious,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          loggedAt: nextLoggedAt,
          updatedAt: now,
        });

        const recalc = this.deps.recalculator.recalculate([...otherLogs, updatedLog], {
          enableReserveStrategy,
          anomalyMinKmpl: user.anomalyMinKmpl,
          anomalyMaxKmpl: user.anomalyMaxKmpl,
        });

        if (recalc.updates.length > 0) {
          await repos.fuelLogs.updateMany(recalc.updates);
        }

        const [maxFuelOdo, maxMaintOdo, maxResetOdo] = await Promise.all([
          repos.fuelLogs.getMaxEffectiveOdometer(vehicleId),
          repos.maintenanceItems.getMaxEffectiveOdometer(vehicleId),
          repos.odometerResets.getMaxEffectiveOdometer(vehicleId),
        ]);

        const synced = this.deps.odometerTracker.computeSyncedCurrentOdometer({
          initialOdometer: vehicle.initialOdometer,
          odometerOffset: vehicle.odometerOffset,
          maxFuelEffectiveOdo: maxFuelOdo,
          maxMaintEffectiveOdo: maxMaintOdo,
          maxResetEffectiveOdo: maxResetOdo,
        });

        await repos.vehicles.updateCurrentOdometer(vehicleId, synced.displayCurrentOdo);

        const items = await repos.maintenanceItems.findItemsByVehicle(vehicleId, false);
        const todayDate = formatIsoDateInTimezone(now, user.timezone);
        const evaluated = this.deps.evaluator.evaluateVehicleItems({
          items,
          effectiveCurrentOdo: synced.effectiveCurrentOdo,
          todayDate,
          nowUtc: now,
        });

        const finalIdx = recalc.orderedLogs.findIndex((l) => l.id === logId);
        const finalLog = (finalIdx >= 0 ? recalc.orderedLogs[finalIdx] : undefined) ?? updatedLog;
        const prevLog = finalIdx > 0 ? recalc.orderedLogs[finalIdx - 1] : undefined;

        return {
          fuelLog: toFuelLogView(finalLog),
          distanceTraveled: prevLog ? finalLog.effectiveOdometer - prevLog.effectiveOdometer : null,
          warnings: recalc.anomalyLogIds.includes(logId) ? (['CONSUMPTION_ANOMALY'] as FuelLogWarning[]) : [],
          reactiveReminders: this.deps.evaluator.filterReactiveAlerts(evaluated),
          affectedFromOdo: Math.min(existing.effectiveOdometer, nextEffectiveOdo),
        };
      },
      { lockVehicleId: vehicleId },
    );

    await this.deps.eventBus.publish({
      type: 'FuelLogMutated',
      vehicleId,
      affectedFromOdo: txResult.affectedFromOdo,
      userId,
    });

    return {
      fuelLog: txResult.fuelLog,
      distanceTraveled: txResult.distanceTraveled,
      warnings: txResult.warnings,
      reactiveReminders: txResult.reactiveReminders,
    };
  }

  async deleteFuelLog(
    userId: string,
    vehicleId: string,
    logId: string,
  ): Promise<{ deletedId: string; newCurrentOdometer: number }> {
    const enableReserveStrategy = this.deps.enableReserveStrategy ?? false;

    const txResult = await this.deps.uow.runInTransaction(
      async (repos) => {
        const user = await repos.users.findById(userId);
        if (!user) {
          throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
        }

        const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
        if (!vehicle) {
          throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
        }

        const existing = await repos.fuelLogs.findById(logId);
        if (!existing || existing.vehicleId !== vehicleId) {
          throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 404, 'Log BBM tidak ditemukan.');
        }

        await repos.fuelLogs.delete(logId);

        const remainingLogs = await repos.fuelLogs.findAllOrderedChronologically(vehicleId);
        const recalc = this.deps.recalculator.recalculate(remainingLogs, {
          enableReserveStrategy,
          anomalyMinKmpl: user.anomalyMinKmpl,
          anomalyMaxKmpl: user.anomalyMaxKmpl,
        });

        if (recalc.updates.length > 0) {
          await repos.fuelLogs.updateMany(recalc.updates);
        }

        const [maxFuelOdo, maxMaintOdo, maxResetOdo] = await Promise.all([
          repos.fuelLogs.getMaxEffectiveOdometer(vehicleId),
          repos.maintenanceItems.getMaxEffectiveOdometer(vehicleId),
          repos.odometerResets.getMaxEffectiveOdometer(vehicleId),
        ]);

        const synced = this.deps.odometerTracker.computeSyncedCurrentOdometer({
          initialOdometer: vehicle.initialOdometer,
          odometerOffset: vehicle.odometerOffset,
          maxFuelEffectiveOdo: maxFuelOdo,
          maxMaintEffectiveOdo: maxMaintOdo,
          maxResetEffectiveOdo: maxResetOdo,
        });

        await repos.vehicles.updateCurrentOdometer(vehicleId, synced.displayCurrentOdo);

        return {
          deletedId: logId,
          newCurrentOdometer: synced.displayCurrentOdo,
          affectedFromOdo: existing.effectiveOdometer,
        };
      },
      { lockVehicleId: vehicleId },
    );

    await this.deps.eventBus.publish({
      type: 'FuelLogMutated',
      vehicleId,
      affectedFromOdo: txResult.affectedFromOdo,
      userId,
    });

    return {
      deletedId: txResult.deletedId,
      newCurrentOdometer: txResult.newCurrentOdometer,
    };
  }
}
