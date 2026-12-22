import {
  AppError,
  ERROR_CODES,
  type CreateVehicleInput,
  type HealthStatus,
  type UpdateVehicleInput,
} from '@jejakodo/shared';
import type { MaintenanceLogRecord } from '../../domain/entities/maintenance.entity.js';
import type { VehicleRecord } from '../../domain/entities/vehicle.entity.js';
import type { IClock, IIdGenerator } from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';
import { MaintenanceEvaluator } from '../../domain/services/maintenance-evaluator.js';
import { VehicleSeeder } from '../../domain/services/vehicle-seeder.js';
import { STATUS_RANK } from '../../domain/strategies/reminder-policy.strategy.js';

export interface VehicleView {
  readonly id: string;
  readonly name: string;
  readonly brand: string;
  readonly model: string;
  readonly year: number;
  readonly plateNumber: string | null;
  readonly type: VehicleRecord['type'];
  readonly coolingType: VehicleRecord['coolingType'];
  readonly tankCapacity: number;
  readonly initialOdometer: number;
  readonly currentOdometer: number;
  readonly odometerOffset: number;
  readonly effectiveCurrentOdo: number;
  readonly isArchived: boolean;
  readonly isDefault: boolean;
  readonly worstHealthStatus?: HealthStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateVehicleResult {
  readonly vehicle: VehicleView;
  readonly seededItemsCount: number;
}

export interface VehicleUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly seeder: VehicleSeeder;
  readonly evaluator: MaintenanceEvaluator;
  readonly idGen: IIdGenerator;
  readonly clock: IClock;
}

const isoDateFormatterCache = new Map<string, Intl.DateTimeFormat | null>();

export function formatIsoDateInTimezone(date: Date, timezone: string): string {
  let formatter = isoDateFormatterCache.get(timezone);
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    } catch {
      formatter = null;
    }
    isoDateFormatterCache.set(timezone, formatter);
  }
  return formatter ? formatter.format(date) : date.toISOString().slice(0, 10);
}

function toVehicleView(
  vehicle: VehicleRecord,
  defaultVehicleId: string | null,
  worstHealthStatus?: HealthStatus,
): VehicleView {
  return {
    id: vehicle.id,
    name: vehicle.name,
    brand: vehicle.brand,
    model: vehicle.model,
    year: vehicle.year,
    plateNumber: vehicle.plateNumber,
    type: vehicle.type,
    coolingType: vehicle.coolingType,
    tankCapacity: vehicle.tankCapacity,
    initialOdometer: vehicle.initialOdometer,
    currentOdometer: vehicle.currentOdometer,
    odometerOffset: vehicle.odometerOffset,
    effectiveCurrentOdo: vehicle.currentOdometer + vehicle.odometerOffset,
    isArchived: vehicle.isArchived,
    isDefault: defaultVehicleId === vehicle.id,
    ...(worstHealthStatus !== undefined ? { worstHealthStatus } : {}),
    createdAt: vehicle.createdAt.toISOString(),
    updatedAt: vehicle.updatedAt.toISOString(),
  };
}

export class VehicleUseCase {
  constructor(private readonly deps: VehicleUseCaseDeps) {}

  async listVehicles(userId: string, includeArchived = false): Promise<VehicleView[]> {
    const nowUtc = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      const todayDate = formatIsoDateInTimezone(nowUtc, user.timezone);
      const vehicles = await repos.vehicles.findAllByUser(userId, includeArchived);
      const results: VehicleView[] = [];

      for (const vehicle of vehicles) {
        const items = await repos.maintenanceItems.findItemsByVehicle(vehicle.id, false);
        const effectiveCurrentOdo = vehicle.currentOdometer + vehicle.odometerOffset;
        const evaluated = this.deps.evaluator.evaluateVehicleItems({
          items,
          effectiveCurrentOdo,
          todayDate,
          nowUtc,
        });

        let worst: HealthStatus = 'UNINITIALIZED';
        for (const entry of evaluated) {
          if (STATUS_RANK[entry.evaluation.status] > STATUS_RANK[worst]) {
            worst = entry.evaluation.status;
          }
        }

        results.push(toVehicleView(vehicle, user.defaultVehicleId, worst));
      }

      return results;
    });
  }

  async getVehicle(userId: string, vehicleId: string): Promise<VehicleView> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!vehicle) {
        throw new AppError(
          ERROR_CODES.VEHICLE_NOT_FOUND,
          404,
          'Motor tidak ditemukan.',
        );
      }

      return toVehicleView(vehicle, user.defaultVehicleId);
    });
  }

  async createVehicle(userId: string, input: CreateVehicleInput): Promise<CreateVehicleResult> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      const vehicle = await repos.vehicles.create({
        id: this.deps.idGen.generateUuidV7(),
        userId,
        name: input.name,
        brand: input.brand,
        model: input.model,
        year: input.year,
        plateNumber: input.plateNumber ?? null,
        type: input.type,
        coolingType: input.coolingType,
        tankCapacity: input.tankCapacity,
        initialOdometer: input.initialOdometer,
        currentOdometer: input.initialOdometer,
        odometerOffset: 0,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      });

      let seededItems = this.deps.seeder.generateInitialMaintenanceItems({
        vehicleId: vehicle.id,
        vehicleType: vehicle.type,
        coolingType: vehicle.coolingType,
        now,
        idGenerator: this.deps.idGen,
      });

      let initialOilLog: MaintenanceLogRecord | null = null;
      if (input.initialOilChange) {
        const oilIndex = seededItems.findIndex((item) => item.category === 'OIL');
        const oilItem = oilIndex >= 0 ? seededItems[oilIndex] : undefined;
        if (oilItem) {
          const rawDate = input.initialOilChange.servicedAt;
          const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(rawDate);
          const servicedAtDate = isDateOnly
            ? new Date(`${rawDate}T00:00:00.000Z`)
            : new Date(rawDate);
          const servicedDateStr = isDateOnly
            ? rawDate
            : formatIsoDateInTimezone(servicedAtDate, user.timezone);

          const updatedOilItem = this.deps.seeder.applyServiceRecord({
            item: oilItem,
            effectiveOdo: input.initialOilChange.odometer,
            servicedDate: servicedDateStr,
            oilBaseType: input.initialOilChange.oilBaseType,
            updateIntervalToPreset: true,
            now,
          });

          seededItems = seededItems.map((item, idx) =>
            idx === oilIndex ? updatedOilItem : item,
          );

          initialOilLog = {
            id: this.deps.idGen.generateUuidV7(),
            maintenanceItemId: oilItem.id,
            vehicleId: vehicle.id,
            serviceSessionId: null,
            odometer: input.initialOilChange.odometer,
            effectiveOdometer: input.initialOilChange.odometer,
            cost: input.initialOilChange.cost ?? null,
            oilBaseType: input.initialOilChange.oilBaseType,
            brandOrSpec: input.initialOilChange.brandOrSpec ?? null,
            notes: 'Catatan oli awal saat onboarding',
            source: 'WEB',
            servicedAt: servicedAtDate,
            createdAt: now,
            updatedAt: now,
          };
        }
      }

      await repos.maintenanceItems.createItems(seededItems);
      if (initialOilLog) {
        await repos.maintenanceItems.createLog(initialOilLog);
      }

      let nextDefaultVehicleId = user.defaultVehicleId;
      if (nextDefaultVehicleId === null) {
        await repos.users.update(userId, { defaultVehicleId: vehicle.id, updatedAt: now });
        nextDefaultVehicleId = vehicle.id;
      }

      return {
        vehicle: toVehicleView(vehicle, nextDefaultVehicleId),
        seededItemsCount: seededItems.length,
      };
    });
  }

  async updateVehicle(
    userId: string,
    vehicleId: string,
    input: UpdateVehicleInput,
  ): Promise<VehicleView> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      const existing = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!existing) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      const updated = await repos.vehicles.update(vehicleId, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.brand !== undefined ? { brand: input.brand } : {}),
        ...(input.model !== undefined ? { model: input.model } : {}),
        ...(input.year !== undefined ? { year: input.year } : {}),
        ...(input.plateNumber !== undefined ? { plateNumber: input.plateNumber } : {}),
        ...(input.coolingType !== undefined ? { coolingType: input.coolingType } : {}),
        ...(input.tankCapacity !== undefined ? { tankCapacity: input.tankCapacity } : {}),
        updatedAt: now,
      });

      return toVehicleView(updated, user.defaultVehicleId);
    });
  }

  async setDefaultVehicle(userId: string, vehicleId: string): Promise<VehicleView> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!vehicle) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }
      if (vehicle.isArchived) {
        throw new AppError(
          ERROR_CODES.CANNOT_SET_ARCHIVED_DEFAULT,
          422,
          'Motor yang diarsipkan tidak dapat dijadikan motor aktif default.',
        );
      }

      await repos.users.update(userId, { defaultVehicleId: vehicle.id, updatedAt: now });
      return toVehicleView(vehicle, vehicle.id);
    });
  }

  async archiveVehicle(
    userId: string,
    vehicleId: string,
    archived: boolean,
  ): Promise<VehicleView> {
    const now = this.deps.clock.now();

    return this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      const existing = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!existing) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      const updated = await repos.vehicles.update(vehicleId, {
        isArchived: archived,
        updatedAt: now,
      });

      let nextDefaultVehicleId = user.defaultVehicleId;
      if (archived && user.defaultVehicleId === vehicleId) {
        const replacement = await repos.vehicles.findFirstActiveByUserExcluding(userId, vehicleId);
        nextDefaultVehicleId = replacement?.id ?? null;
        await repos.users.update(userId, {
          defaultVehicleId: nextDefaultVehicleId,
          updatedAt: now,
        });
      } else if (!archived && user.defaultVehicleId === null) {
        nextDefaultVehicleId = vehicleId;
        await repos.users.update(userId, {
          defaultVehicleId: vehicleId,
          updatedAt: now,
        });
      }

      return toVehicleView(updated, nextDefaultVehicleId);
    });
  }

  async deleteVehicle(userId: string, vehicleId: string): Promise<void> {
    const now = this.deps.clock.now();

    await this.deps.uow.runInTransaction(async (repos) => {
      const user = await repos.users.findById(userId);
      if (!user) {
        throw new AppError(ERROR_CODES.AUTH_UNAUTHORIZED, 401, 'Pengguna tidak ditemukan.');
      }

      const existing = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!existing) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      if (user.defaultVehicleId === vehicleId) {
        const replacement = await repos.vehicles.findFirstActiveByUserExcluding(userId, vehicleId);
        await repos.users.update(userId, {
          defaultVehicleId: replacement?.id ?? null,
          updatedAt: now,
        });
      }

      await repos.vehicles.delete(vehicleId);
    });
  }
}
