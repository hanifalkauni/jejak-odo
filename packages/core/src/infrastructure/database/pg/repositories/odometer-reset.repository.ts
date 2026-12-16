import { asc, eq } from 'drizzle-orm';
import type { OdometerResetRecord } from '../../../../domain/entities/vehicle.entity.js';
import type { IOdometerResetRepository } from '../../../../domain/ports/repositories.port.js';
import { mapOdometerResetRow, type DbExecutor } from '../mappers.js';
import { odometerResets } from '../schema.js';

export class PgOdometerResetRepository implements IOdometerResetRepository {
  constructor(private readonly db: DbExecutor) {}

  async findAllByVehicle(vehicleId: string): Promise<OdometerResetRecord[]> {
    const rows = await this.db
      .select()
      .from(odometerResets)
      .where(eq(odometerResets.vehicleId, vehicleId))
      .orderBy(asc(odometerResets.resetAt));
    return rows.map(mapOdometerResetRow);
  }

  async getMaxEffectiveOdometer(vehicleId: string): Promise<number | null> {
    const resets = await this.findAllByVehicle(vehicleId);
    if (resets.length === 0) return null;

    let cumulativeOffset = 0;
    let maxEffective = 0;
    for (const reset of resets) {
      cumulativeOffset += reset.offsetAdded;
      const effectiveAtReset = cumulativeOffset + reset.newOdometer;
      if (effectiveAtReset > maxEffective) {
        maxEffective = effectiveAtReset;
      }
    }
    return maxEffective;
  }

  async create(reset: OdometerResetRecord): Promise<OdometerResetRecord> {
    const rows = await this.db
      .insert(odometerResets)
      .values({
        id: reset.id,
        vehicleId: reset.vehicleId,
        previousOdometer: reset.previousOdometer,
        newOdometer: reset.newOdometer,
        offsetAdded: reset.offsetAdded,
        resetAt: reset.resetAt,
        notes: reset.notes,
        createdAt: reset.createdAt,
      })
      .returning();
    return mapOdometerResetRow(rows[0]!);
  }
}
