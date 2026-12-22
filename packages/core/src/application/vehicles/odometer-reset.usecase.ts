import { AppError, ERROR_CODES, type CreateOdometerResetInput } from '@jejakodo/shared';
import type { OdometerResetRecord } from '../../domain/entities/vehicle.entity.js';
import type { IDomainEventBus } from '../../domain/events/domain-events.js';
import type { IClock, IIdGenerator } from '../../domain/ports/security.port.js';
import type { IUnitOfWork } from '../../domain/ports/unit-of-work.port.js';
import { OdometerTracker } from '../../domain/services/odometer-tracker.js';

export interface OdometerResetView {
  readonly id: string;
  readonly vehicleId: string;
  readonly previousOdometer: number;
  readonly newOdometer: number;
  readonly offsetAdded: number;
  readonly resetAt: string;
  readonly notes: string | null;
  readonly createdAt: string;
}

export interface RecordOdometerResetResult {
  readonly reset: OdometerResetView;
  readonly vehicle: {
    readonly id: string;
    readonly currentOdometer: number;
    readonly odometerOffset: number;
    readonly effectiveCurrentOdo: number;
  };
}

export interface OdometerResetUseCaseDeps {
  readonly uow: IUnitOfWork;
  readonly eventBus: IDomainEventBus;
  readonly odometerTracker: OdometerTracker;
  readonly idGen: IIdGenerator;
  readonly clock: IClock;
}

function toResetView(record: OdometerResetRecord): OdometerResetView {
  return {
    id: record.id,
    vehicleId: record.vehicleId,
    previousOdometer: record.previousOdometer,
    newOdometer: record.newOdometer,
    offsetAdded: record.offsetAdded,
    resetAt: record.resetAt.toISOString(),
    notes: record.notes,
    createdAt: record.createdAt.toISOString(),
  };
}

export class OdometerResetUseCase {
  constructor(private readonly deps: OdometerResetUseCaseDeps) {}

  async listResets(userId: string, vehicleId: string): Promise<OdometerResetView[]> {
    return this.deps.uow.runInTransaction(async (repos) => {
      const vehicle = await repos.vehicles.findByIdForUser(vehicleId, userId);
      if (!vehicle) {
        throw new AppError(ERROR_CODES.VEHICLE_NOT_FOUND, 404, 'Motor tidak ditemukan.');
      }

      const resets = await repos.odometerResets.findAllByVehicle(vehicleId);
      return [...resets].reverse().map(toResetView);
    });
  }

  async recordReset(
    userId: string,
    vehicleId: string,
    input: CreateOdometerResetInput,
  ): Promise<RecordOdometerResetResult> {
    const now = this.deps.clock.now();
    const resetAt = input.resetAt ? new Date(input.resetAt) : now;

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

        const offsetAdded = this.deps.odometerTracker.computeResetOffset(
          vehicle.currentOdometer,
          input.previousOdometer,
          input.newOdometer,
        );

        const created = await repos.odometerResets.create({
          id: this.deps.idGen.generateUuidV7(),
          vehicleId,
          previousOdometer: input.previousOdometer,
          newOdometer: input.newOdometer,
          offsetAdded,
          resetAt,
          notes: input.notes ?? null,
          createdAt: now,
        });

        const nextOdometerOffset = vehicle.odometerOffset + offsetAdded;

        const [maxFuelOdo, maxMaintOdo, maxResetOdo] = await Promise.all([
          repos.fuelLogs.getMaxEffectiveOdometer(vehicleId),
          repos.maintenanceItems.getMaxEffectiveOdometer(vehicleId),
          repos.odometerResets.getMaxEffectiveOdometer(vehicleId),
        ]);

        const synced = this.deps.odometerTracker.computeSyncedCurrentOdometer({
          initialOdometer: vehicle.initialOdometer,
          odometerOffset: nextOdometerOffset,
          maxFuelEffectiveOdo: maxFuelOdo,
          maxMaintEffectiveOdo: maxMaintOdo,
          maxResetEffectiveOdo: Math.max(
            maxResetOdo ?? 0,
            nextOdometerOffset + input.newOdometer,
          ),
        });

        const updatedVehicle = await repos.vehicles.update(vehicleId, {
          odometerOffset: nextOdometerOffset,
          currentOdometer: synced.displayCurrentOdo,
          updatedAt: now,
        });

        return {
          reset: toResetView(created),
          vehicle: {
            id: updatedVehicle.id,
            currentOdometer: updatedVehicle.currentOdometer,
            odometerOffset: updatedVehicle.odometerOffset,
            effectiveCurrentOdo: updatedVehicle.currentOdometer + updatedVehicle.odometerOffset,
          },
          offsetAdded,
        };
      },
      { lockVehicleId: vehicleId },
    );

    await this.deps.eventBus.publish({
      type: 'OdometerResetRecorded',
      vehicleId,
      offsetAdded: txResult.offsetAdded,
    });

    return {
      reset: txResult.reset,
      vehicle: txResult.vehicle,
    };
  }
}
