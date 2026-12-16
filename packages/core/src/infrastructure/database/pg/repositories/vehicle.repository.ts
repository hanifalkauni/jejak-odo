import { and, asc, eq, ne } from 'drizzle-orm';
import type { OdometerSnapshot, VehicleRecord } from '../../../../domain/entities/vehicle.entity.js';
import type { IVehicleRepository } from '../../../../domain/ports/repositories.port.js';
import { mapVehicleRow, type DbExecutor } from '../mappers.js';
import { vehicles } from '../schema.js';

export class PgVehicleRepository implements IVehicleRepository {
  constructor(private readonly db: DbExecutor) {}

  async findById(id: string): Promise<VehicleRecord | null> {
    const rows = await this.db.select().from(vehicles).where(eq(vehicles.id, id)).limit(1);
    return rows[0] ? mapVehicleRow(rows[0]) : null;
  }

  async findByIdForUser(id: string, userId: string): Promise<VehicleRecord | null> {
    const rows = await this.db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.id, id), eq(vehicles.userId, userId)))
      .limit(1);
    return rows[0] ? mapVehicleRow(rows[0]) : null;
  }

  async findAllByUser(userId: string, includeArchived = false): Promise<VehicleRecord[]> {
    const condition = includeArchived
      ? eq(vehicles.userId, userId)
      : and(eq(vehicles.userId, userId), eq(vehicles.isArchived, false));

    const rows = await this.db
      .select()
      .from(vehicles)
      .where(condition)
      .orderBy(asc(vehicles.createdAt));

    return rows.map(mapVehicleRow);
  }

  async findFirstActiveByUserExcluding(
    userId: string,
    excludeVehicleId: string,
  ): Promise<VehicleRecord | null> {
    const rows = await this.db
      .select()
      .from(vehicles)
      .where(
        and(
          eq(vehicles.userId, userId),
          eq(vehicles.isArchived, false),
          ne(vehicles.id, excludeVehicleId),
        ),
      )
      .orderBy(asc(vehicles.createdAt))
      .limit(1);
    return rows[0] ? mapVehicleRow(rows[0]) : null;
  }

  async create(vehicle: VehicleRecord): Promise<VehicleRecord> {
    const rows = await this.db
      .insert(vehicles)
      .values({
        id: vehicle.id,
        userId: vehicle.userId,
        name: vehicle.name,
        brand: vehicle.brand,
        model: vehicle.model,
        year: vehicle.year,
        plateNumber: vehicle.plateNumber,
        type: vehicle.type,
        coolingType: vehicle.coolingType,
        tankCapacity: vehicle.tankCapacity.toFixed(2),
        initialOdometer: vehicle.initialOdometer,
        currentOdometer: vehicle.currentOdometer,
        odometerOffset: vehicle.odometerOffset,
        isArchived: vehicle.isArchived,
        createdAt: vehicle.createdAt,
        updatedAt: vehicle.updatedAt,
      })
      .returning();
    return mapVehicleRow(rows[0]!);
  }

  async update(id: string, patch: Partial<VehicleRecord>): Promise<VehicleRecord> {
    const rows = await this.db
      .update(vehicles)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.brand !== undefined ? { brand: patch.brand } : {}),
        ...(patch.model !== undefined ? { model: patch.model } : {}),
        ...(patch.year !== undefined ? { year: patch.year } : {}),
        ...(patch.plateNumber !== undefined ? { plateNumber: patch.plateNumber } : {}),
        ...(patch.type !== undefined ? { type: patch.type } : {}),
        ...(patch.coolingType !== undefined ? { coolingType: patch.coolingType } : {}),
        ...(patch.tankCapacity !== undefined
          ? { tankCapacity: patch.tankCapacity.toFixed(2) }
          : {}),
        ...(patch.currentOdometer !== undefined
          ? { currentOdometer: patch.currentOdometer }
          : {}),
        ...(patch.odometerOffset !== undefined ? { odometerOffset: patch.odometerOffset } : {}),
        ...(patch.isArchived !== undefined ? { isArchived: patch.isArchived } : {}),
        updatedAt: patch.updatedAt ?? new Date(),
      })
      .where(eq(vehicles.id, id))
      .returning();
    return mapVehicleRow(rows[0]!);
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(vehicles).where(eq(vehicles.id, id));
  }

  async getOdometerSnapshot(vehicleId: string): Promise<OdometerSnapshot | null> {
    const vehicle = await this.findById(vehicleId);
    if (!vehicle) return null;
    return {
      initialOdometer: vehicle.initialOdometer,
      currentOdometer: vehicle.currentOdometer,
      odometerOffset: vehicle.odometerOffset,
      effectiveCurrentOdo: vehicle.currentOdometer + vehicle.odometerOffset,
    };
  }

  async updateCurrentOdometer(vehicleId: string, displayOdo: number): Promise<void> {
    await this.db
      .update(vehicles)
      .set({ currentOdometer: displayOdo, updatedAt: new Date() })
      .where(eq(vehicles.id, vehicleId));
  }
}
