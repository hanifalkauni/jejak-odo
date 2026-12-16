import {
  AppError,
  ERROR_CODES,
  type CreateMaintenanceLogInput,
  type HealthStatus,
  type LogSource,
  type UpdateMaintenanceItemInput,
  type UpdateMaintenanceLogInput,
} from '@jejakodo/shared';
import type {
  MaintenanceItemRecord,
  MaintenanceLogRecord,
} from '../../domain/entities/maintenance.entity.js';
import type { IDomainEventBus } from '../../domain/events/domain-events.js';
import type { IClock, IIdGenerator } from '../../domain/ports/security.port.js';
import type {
  IUnitOfWork,
  TransactionalRepositories,
} from '../../domain/ports/unit-of-work.port.js';
import { MaintenanceEvaluator } from '../../domain/services/maintenance-evaluator.js';
import { OdometerTracker } from '../../domain/services/odometer-tracker.js';
import { VehicleSeeder, addMonthsToIsoDate } from '../../domain/services/vehicle-seeder.js';
import { formatIsoDateInTimezone } from '../vehicles/vehicle.usecase.js';

export interface MaintenanceItemView {
  readonly id: string;
  readonly vehicleId: string;
  readonly name: string;
  readonly category: MaintenanceItemRecord['category'];
  readonly actionType: MaintenanceItemRecord['actionType'];
  readonly currentOilBaseType: MaintenanceItemRecord['currentOilBaseType'];
  readonly intervalKm: number | null;
  readonly intervalMonths: number | null;
  readonly intervalOilCycles: number | null;
  readonly oilCyclesSinceLast: number;
  readonly isCustomIntervalLocked: boolean;
  readonly warningKmOverride: number | null;
  readonly warningDaysOverride: number | null;
  readonly lastServiceOdo: number | null;
  readonly lastServiceDate: string | null;
  readonly nextDueOdo: number | null;
  readonly nextDueDate: string | null;
  readonly kmTraveled: number | null;
  readonly kmRemaining: number | null;
  readonly daysRemaining: number | null;
  readonly healthStatus: HealthStatus;
  readonly isSnoozed: boolean;
  readonly snoozedUntil: string | null;
  readonly isCustom: boolean;
  readonly isActive: boolean;
}

export interface MaintenanceLogView {
  readonly id: string;
  readonly maintenanceItemId: string;
  readonly vehicleId: string;
  readonly serviceSessionId: string | null;
  readonly odometer: number;
  readonly effectiveOdometer: number;
  readonly cost: number | null;
  readonly oilBaseType: MaintenanceLogRecord['oilBaseType'];
  readonly brandOrSpec: string | null;
  readonly notes: string | null;
  readonly source: MaintenanceLogRecord['source'];
  readonly servicedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MaintenanceUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly eventBus: IDomainEventBus;
  readonly seeder: VehicleSeeder;
  readonly evaluator: MaintenanceEvaluator;
  readonly odometerTracker: OdometerTracker;
  readonly idGen: IIdGenerator;
  readonly clock: IClock;
}

function toMaintenanceItemView(
  item: MaintenanceItemRecord,
  effectiveCurrentOdo: number,
  evaluation: {
    status: HealthStatus;
    kmRemaining: number | null;
    daysRemaining: number | null;
    isSnoozed: boolean;
  },
): MaintenanceItemView {
  return {
    id: item.id,
    vehicleId: item.vehicleId,
    name: item.name,
    category: item.category,
    actionType: item.actionType,
    currentOilBaseType: item.currentOilBaseType,
    intervalKm: item.intervalKm,
    intervalMonths: item.intervalMonths,
    intervalOilCycles: item.intervalOilCycles,
    oilCyclesSinceLast: item.oilCyclesSinceLast,
    isCustomIntervalLocked: item.isCustomIntervalLocked,
    warningKmOverride: item.warningKmOverride,
    warningDaysOverride: item.warningDaysOverride,
    lastServiceOdo: item.lastServiceOdo,
    lastServiceDate: item.lastServiceDate,
    nextDueOdo: item.nextDueOdo,
    nextDueDate: item.nextDueDate,
    kmTraveled:
      item.lastServiceOdo !== null ? Math.max(0, effectiveCurrentOdo - item.lastServiceOdo) : null,
    kmRemaining: evaluation.kmRemaining,
    daysRemaining: evaluation.daysRemaining,
    healthStatus: evaluation.status,
    isSnoozed: evaluation.isSnoozed,
    snoozedUntil: item.snoozedUntil ? item.snoozedUntil.toISOString() : null,
    isCustom: item.isCustom,
    isActive: item.isActive,
  };
}

function toMaintenanceLogView(log: MaintenanceLogRecord): MaintenanceLogView {
  return {
    id: log.id,
    maintenanceItemId: log.maintenanceItemId,
    vehicleId: log.vehicleId,
    serviceSessionId: log.serviceSessionId,
    odometer: log.odometer,
    effectiveOdometer: log.effectiveOdometer,
    cost: log.cost,
    oilBaseType: log.oilBaseType,
    brandOrSpec: log.brandOrSpec,
    notes: log.notes,
    source: log.source,
    servicedAt: log.servicedAt.toISOString(),
    createdAt: log.createdAt.toISOString(),
    updatedAt: log.updatedAt.toISOString(),
  };
}

export class MaintenanceUseCase {
  constructor(private readonly deps: MaintenanceUseCaseDeps) {}

  async listMaintenanceItems(
    userId: string,
    vehicleId: string,
    includeInactive = false,
  ): Promise<MaintenanceItemView[]> {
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

      const items = await repos.maintenanceItems.findItemsByVehicle(vehicleId, includeInactive);
      const effectiveCurrentOdo = vehicle.currentOdometer + vehicle.odometerOffset;
      const todayDate = formatIsoDateInTimezone(nowUtc, user.timezone);

      const evaluated = this.deps.evaluator.evaluateVehicleItems({
        items,
        effectiveCurrentOdo,
        todayDate,
        nowUtc,
      });

      return evaluated.map(({ item, evaluation }) =>
        toMaintenanceItemView(item, effectiveCurrentOdo, evaluation),
      );
    });
  }

  async updateMaintenanceItem(
    userId: string,
    vehicleId: string,
    itemId: string,
    input: UpdateMaintenanceItemInput,
  ): Promise<MaintenanceItemView> {
    const nowUtc = this.deps.clock.now();

    return this.deps.uow.runInTransaction(
      async (repos) => {
        const user = await repos.users.findById(userId);
        if (!user) {
          throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
        }

        const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
        if (!vehicle) {
          throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
        }

        const existing = await repos.maintenanceItems.findItemById(itemId);
        if (!existing || existing.vehicleId !== vehicleId) {
          throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 404, 'Komponen tidak ditemukan.');
        }

        const nextIntervalKm =
          input.intervalKm !== undefined ? input.intervalKm : existing.intervalKm;
        const nextIntervalMonths =
          input.intervalMonths !== undefined ? input.intervalMonths : existing.intervalMonths;

        const nextDueOdo =
          existing.lastServiceOdo !== null && nextIntervalKm !== null
            ? existing.lastServiceOdo + nextIntervalKm
            : existing.lastServiceOdo !== null
              ? null
              : existing.nextDueOdo;

        const nextDueDate =
          existing.lastServiceDate !== null && nextIntervalMonths !== null
            ? addMonthsToIsoDate(existing.lastServiceDate, nextIntervalMonths)
            : existing.lastServiceDate !== null
              ? null
              : existing.nextDueDate;

        const updated = await repos.maintenanceItems.updateItem(itemId, {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.actionType !== undefined ? { actionType: input.actionType } : {}),
          ...(input.intervalKm !== undefined ? { intervalKm: input.intervalKm } : {}),
          ...(input.intervalMonths !== undefined ? { intervalMonths: input.intervalMonths } : {}),
          ...(input.intervalOilCycles !== undefined
            ? { intervalOilCycles: input.intervalOilCycles }
            : {}),
          ...(input.warningKmOverride !== undefined
            ? { warningKmOverride: input.warningKmOverride }
            : {}),
          ...(input.warningDaysOverride !== undefined
            ? { warningDaysOverride: input.warningDaysOverride }
            : {}),
          ...(input.isCustomIntervalLocked !== undefined
            ? { isCustomIntervalLocked: input.isCustomIntervalLocked }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          nextDueOdo,
          nextDueDate,
          updatedAt: nowUtc,
        });

        const allItems = await repos.maintenanceItems.findItemsByVehicle(vehicleId, true);
        const effectiveCurrentOdo = vehicle.currentOdometer + vehicle.odometerOffset;
        const todayDate = formatIsoDateInTimezone(nowUtc, user.timezone);
        const evaluatedList = this.deps.evaluator.evaluateVehicleItems({
          items: allItems,
          effectiveCurrentOdo,
          todayDate,
          nowUtc,
        });
        const match = evaluatedList.find((e) => e.item.id === updated.id)!;

        return toMaintenanceItemView(updated, effectiveCurrentOdo, match.evaluation);
      },
      { lockVehicleId: vehicleId },
    );
  }

  async listMaintenanceLogs(
    userId: string,
    vehicleId: string,
    query: { page: number; limit: number; maintenanceItemId?: string },
  ): Promise<{
    items: MaintenanceLogView[];
    meta: { page: number; limit: number; total: number };
  }> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!vehicle) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      const res = await repos.maintenanceItems.findPaginatedLogsByVehicle(vehicleId, query);
      return {
        items: res.items.map(toMaintenanceLogView),
        meta: {
          page: query.page,
          limit: query.limit,
          total: res.total,
        },
      };
    });
  }

  async recordMaintenanceLog(
    userId: string,
    vehicleId: string,
    input: CreateMaintenanceLogInput,
    source: LogSource = 'WEB',
  ): Promise<{ log: MaintenanceLogView; item: MaintenanceItemView }> {
    const now = this.deps.clock.now();
    const servicedAt = input.servicedAt ? new Date(input.servicedAt) : now;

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

        const item = await repos.maintenanceItems.findItemById(input.maintenanceItemId);
        if (!item || item.vehicleId !== vehicleId) {
          throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 404, 'Komponen tidak ditemukan.');
        }

        const resets = await repos.odometerResets.findAllByVehicle(vehicleId);
        const effectiveOdometer = this.deps.odometerTracker.computeEffectiveOdometer(
          input.odometer,
          servicedAt,
          resets,
        );

        const createdLog = await repos.maintenanceItems.createLog({
          id: this.deps.idGen.generateUuidV7(),
          maintenanceItemId: item.id,
          vehicleId,
          serviceSessionId: null,
          odometer: input.odometer,
          effectiveOdometer,
          cost: input.cost ?? null,
          oilBaseType: input.oilBaseType ?? null,
          brandOrSpec: input.brandOrSpec ?? null,
          notes: input.notes ?? null,
          source,
          servicedAt,
          createdAt: now,
          updatedAt: now,
        });

        await this.reconcileItemFromLogs(repos, item, user.timezone, now, {
          updateIntervalToPreset: input.updateIntervalToPreset,
        });

        await this.recalculateOilCyclesForVehicle(repos, vehicleId, now);

        const displayOdo = await this.syncVehicleOdometer(repos, vehicleId);
        const refreshedVehicle = await repos.vehicles.findById(vehicleId);
        const effectiveCurrentOdo =
          displayOdo + (refreshedVehicle?.odometerOffset ?? vehicle.odometerOffset);

        const allItems = await repos.maintenanceItems.findItemsByVehicle(vehicleId, true);
        const todayDate = formatIsoDateInTimezone(now, user.timezone);
        const evaluated = this.deps.evaluator.evaluateVehicleItems({
          items: allItems,
          effectiveCurrentOdo,
          todayDate,
          nowUtc: now,
        });
        const match = evaluated.find((e) => e.item.id === item.id)!;

        return {
          log: toMaintenanceLogView(createdLog),
          item: toMaintenanceItemView(match.item, effectiveCurrentOdo, match.evaluation),
          isOilChange: item.category === 'OIL',
        };
      },
      { lockVehicleId: vehicleId },
    );

    await this.deps.eventBus.publish({
      type: 'ServiceLogRecorded',
      vehicleId,
      maintenanceItemId: input.maintenanceItemId,
      isOilChange: txResult.isOilChange,
    });

    return {
      log: txResult.log,
      item: txResult.item,
    };
  }

  async updateMaintenanceLog(
    userId: string,
    vehicleId: string,
    logId: string,
    input: UpdateMaintenanceLogInput,
  ): Promise<{ log: MaintenanceLogView; item: MaintenanceItemView }> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(
      async (repos) => {
        const user = await repos.users.findById(userId);
        if (!user) {
          throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
        }

        const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
        if (!vehicle) {
          throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
        }

        const existingLog = await repos.maintenanceItems.findLogById(logId);
        if (!existingLog || existingLog.vehicleId !== vehicleId) {
          throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 404, 'Log servis tidak ditemukan.');
        }

        const item = await repos.maintenanceItems.findItemById(existingLog.maintenanceItemId);
        if (!item) {
          throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 404, 'Komponen tidak ditemukan.');
        }

        const nextServicedAt = input.servicedAt
          ? new Date(input.servicedAt)
          : existingLog.servicedAt;
        const nextDisplayOdo = input.odometer ?? existingLog.odometer;
        const resets = await repos.odometerResets.findAllByVehicle(vehicleId);
        const nextEffectiveOdo =
          input.odometer !== undefined || input.servicedAt !== undefined
            ? this.deps.odometerTracker.computeEffectiveOdometer(
                nextDisplayOdo,
                nextServicedAt,
                resets,
              )
            : existingLog.effectiveOdometer;

        const updatedLog = await repos.maintenanceItems.updateLog(logId, {
          odometer: nextDisplayOdo,
          effectiveOdometer: nextEffectiveOdo,
          servicedAt: nextServicedAt,
          cost: input.cost !== undefined ? input.cost : existingLog.cost,
          oilBaseType: input.oilBaseType !== undefined ? input.oilBaseType : existingLog.oilBaseType,
          brandOrSpec: input.brandOrSpec !== undefined ? input.brandOrSpec : existingLog.brandOrSpec,
          notes: input.notes !== undefined ? input.notes : existingLog.notes,
          updatedAt: now,
        });

        await this.reconcileItemFromLogs(repos, item, user.timezone, now);
        await this.recalculateOilCyclesForVehicle(repos, vehicleId, now);

        const displayOdo = await this.syncVehicleOdometer(repos, vehicleId);
        const effectiveCurrentOdo = displayOdo + vehicle.odometerOffset;
        const allItems = await repos.maintenanceItems.findItemsByVehicle(vehicleId, true);
        const todayDate = formatIsoDateInTimezone(now, user.timezone);
        const evaluated = this.deps.evaluator.evaluateVehicleItems({
          items: allItems,
          effectiveCurrentOdo,
          todayDate,
          nowUtc: now,
        });
        const match = evaluated.find((e) => e.item.id === item.id)!;

        return {
          log: toMaintenanceLogView(updatedLog),
          item: toMaintenanceItemView(match.item, effectiveCurrentOdo, match.evaluation),
        };
      },
      { lockVehicleId: vehicleId },
    );
  }

  async deleteMaintenanceLog(
    userId: string,
    vehicleId: string,
    logId: string,
  ): Promise<{ deletedId: string; newCurrentOdometer: number }> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(
      async (repos) => {
        const user = await repos.users.findById(userId);
        if (!user) {
          throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
        }

        const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
        if (!vehicle) {
          throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
        }

        const existingLog = await repos.maintenanceItems.findLogById(logId);
        if (!existingLog || existingLog.vehicleId !== vehicleId) {
          throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, 404, 'Log servis tidak ditemukan.');
        }

        const item = await repos.maintenanceItems.findItemById(existingLog.maintenanceItemId);
        await repos.maintenanceItems.deleteLog(logId);

        if (item) {
          await this.reconcileItemFromLogs(repos, item, user.timezone, now);
        }
        await this.recalculateOilCyclesForVehicle(repos, vehicleId, now);

        const newCurrentOdometer = await this.syncVehicleOdometer(repos, vehicleId);
        return { deletedId: logId, newCurrentOdometer };
      },
      { lockVehicleId: vehicleId },
    );
  }

  private async reconcileItemFromLogs(
    repos: TransactionalRepositories,
    item: MaintenanceItemRecord,
    timezone: string,
    now: Date,
    options?: { updateIntervalToPreset?: boolean },
  ): Promise<void> {
    const logs = await repos.maintenanceItems.findLogsByItem(item.id);
    const sorted = [...logs].sort((a, b) => {
      const timeDiff = b.servicedAt.getTime() - a.servicedAt.getTime();
      if (timeDiff !== 0) return timeDiff;
      return b.effectiveOdometer - a.effectiveOdometer;
    });
    const latest = sorted[0];

    if (!latest) {
      await repos.maintenanceItems.updateItem(item.id, {
        currentOilBaseType: null,
        lastServiceOdo: null,
        lastServiceDate: null,
        nextDueOdo: null,
        nextDueDate: null,
        lastNotifiedStatus: null,
        lastNotifiedAt: null,
        snoozedUntil: null,
        updatedAt: now,
      });
      return;
    }

    const servicedDate = formatIsoDateInTimezone(latest.servicedAt, timezone);
    const updated = this.deps.seeder.applyServiceRecord({
      item,
      effectiveOdo: latest.effectiveOdometer,
      servicedDate,
      oilBaseType: latest.oilBaseType,
      updateIntervalToPreset: options?.updateIntervalToPreset ?? true,
      now,
    });

    await repos.maintenanceItems.updateItem(item.id, {
      currentOilBaseType: updated.currentOilBaseType,
      intervalKm: updated.intervalKm,
      intervalMonths: updated.intervalMonths,
      lastServiceOdo: updated.lastServiceOdo,
      lastServiceDate: updated.lastServiceDate,
      nextDueOdo: updated.nextDueOdo,
      nextDueDate: updated.nextDueDate,
      lastNotifiedStatus: null,
      lastNotifiedAt: null,
      snoozedUntil: null,
      updatedAt: now,
    });
  }

  private async recalculateOilCyclesForVehicle(
    repos: TransactionalRepositories,
    vehicleId: string,
    now: Date,
  ): Promise<void> {
    const items = await repos.maintenanceItems.findItemsByVehicle(vehicleId, true);
    const oilItems = items.filter((i) => i.category === 'OIL');
    const cycleTrackedItems = items.filter((i) => i.intervalOilCycles !== null);

    if (cycleTrackedItems.length === 0) return;

    const oilLogs: MaintenanceLogRecord[] = [];
    for (const oilItem of oilItems) {
      const logs = await repos.maintenanceItems.findLogsByItem(oilItem.id);
      oilLogs.push(...logs);
    }

    for (const tracked of cycleTrackedItems) {
      const latestTrackedLog = await repos.maintenanceItems.findLatestLogByItem(tracked.id);
      const count = oilLogs.filter((oilLog) => {
        if (!latestTrackedLog) return true;
        const oilMs = oilLog.servicedAt.getTime();
        const trackedMs = latestTrackedLog.servicedAt.getTime();
        if (oilMs > trackedMs) return true;
        if (oilMs === trackedMs && oilLog.effectiveOdometer > latestTrackedLog.effectiveOdometer) {
          return true;
        }
        return false;
      }).length;

      if (tracked.oilCyclesSinceLast !== count) {
        await repos.maintenanceItems.updateItem(tracked.id, {
          oilCyclesSinceLast: count,
          updatedAt: now,
        });
      }
    }
  }

  private async syncVehicleOdometer(
    repos: TransactionalRepositories,
    vehicleId: string,
  ): Promise<number> {
    const vehicle = await repos.vehicles.findById(vehicleId);
    if (!vehicle) return 0;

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
    return synced.displayCurrentOdo;
  }
}
