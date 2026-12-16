import { and, asc, desc, eq, gte, lte, max, sql, type SQL } from 'drizzle-orm';
import type { FuelLogRecord } from '../../../../domain/entities/fuel-log.entity.js';
import type {
  FuelLogPageQuery,
  IFuelLogRepository,
} from '../../../../domain/ports/repositories.port.js';
import { mapFuelLogRow, type DbExecutor } from '../mappers.js';
import { fuelLogs } from '../schema.js';

export class PgFuelLogRepository implements IFuelLogRepository {
  constructor(private readonly db: DbExecutor) {}

  async findById(id: string): Promise<FuelLogRecord | null> {
    const rows = await this.db.select().from(fuelLogs).where(eq(fuelLogs.id, id)).limit(1);
    return rows[0] ? mapFuelLogRow(rows[0]) : null;
  }

  async findAllOrderedChronologically(vehicleId: string): Promise<FuelLogRecord[]> {
    const rows = await this.db
      .select()
      .from(fuelLogs)
      .where(eq(fuelLogs.vehicleId, vehicleId))
      .orderBy(asc(fuelLogs.loggedAt), asc(fuelLogs.effectiveOdometer), asc(fuelLogs.createdAt));
    return rows.map(mapFuelLogRow);
  }

  async findPaginatedByVehicle(
    vehicleId: string,
    query: FuelLogPageQuery,
  ): Promise<{ items: FuelLogRecord[]; total: number }> {
    const conditions: SQL[] = [eq(fuelLogs.vehicleId, vehicleId)];
    if (query.from) conditions.push(gte(fuelLogs.loggedAt, query.from));
    if (query.to) conditions.push(lte(fuelLogs.loggedAt, query.to));
    if (query.status) conditions.push(eq(fuelLogs.calculationStatus, query.status));

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [countRows, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(fuelLogs)
        .where(whereClause),
      this.db
        .select()
        .from(fuelLogs)
        .where(whereClause)
        .orderBy(desc(fuelLogs.loggedAt), desc(fuelLogs.effectiveOdometer), desc(fuelLogs.createdAt))
        .limit(query.limit)
        .offset(offset),
    ]);

    return {
      items: rows.map(mapFuelLogRow),
      total: countRows[0]?.count ?? 0,
    };
  }

  async getMaxEffectiveOdometer(vehicleId: string): Promise<number | null> {
    const rows = await this.db
      .select({ maxOdo: max(fuelLogs.effectiveOdometer) })
      .from(fuelLogs)
      .where(eq(fuelLogs.vehicleId, vehicleId));
    return rows[0]?.maxOdo ?? null;
  }

  async create(log: FuelLogRecord): Promise<FuelLogRecord> {
    const rows = await this.db
      .insert(fuelLogs)
      .values({
        id: log.id,
        vehicleId: log.vehicleId,
        odometer: log.odometer,
        effectiveOdometer: log.effectiveOdometer,
        liters: log.liters.toFixed(2),
        totalCost: log.totalCost,
        pricePerLiter: log.pricePerLiter,
        fuelType: log.fuelType,
        isFull: log.isFull,
        isReserveMarker: log.isReserveMarker,
        missedPrevious: log.missedPrevious,
        calculationStatus: log.calculationStatus,
        kmPerLiter: log.kmPerLiter !== null ? log.kmPerLiter.toFixed(2) : null,
        costPerKm: log.costPerKm,
        resolvedByLogId: log.resolvedByLogId,
        source: log.source,
        notes: log.notes,
        loggedAt: log.loggedAt,
        createdAt: log.createdAt,
        updatedAt: log.updatedAt,
      })
      .returning();
    return mapFuelLogRow(rows[0]!);
  }

  async update(id: string, patch: Partial<FuelLogRecord>): Promise<FuelLogRecord> {
    const rows = await this.db
      .update(fuelLogs)
      .set({
        ...(patch.odometer !== undefined ? { odometer: patch.odometer } : {}),
        ...(patch.effectiveOdometer !== undefined
          ? { effectiveOdometer: patch.effectiveOdometer }
          : {}),
        ...(patch.liters !== undefined ? { liters: patch.liters.toFixed(2) } : {}),
        ...(patch.totalCost !== undefined ? { totalCost: patch.totalCost } : {}),
        ...(patch.pricePerLiter !== undefined ? { pricePerLiter: patch.pricePerLiter } : {}),
        ...(patch.fuelType !== undefined ? { fuelType: patch.fuelType } : {}),
        ...(patch.isFull !== undefined ? { isFull: patch.isFull } : {}),
        ...(patch.isReserveMarker !== undefined
          ? { isReserveMarker: patch.isReserveMarker }
          : {}),
        ...(patch.missedPrevious !== undefined ? { missedPrevious: patch.missedPrevious } : {}),
        ...(patch.calculationStatus !== undefined
          ? { calculationStatus: patch.calculationStatus }
          : {}),
        ...(patch.kmPerLiter !== undefined
          ? { kmPerLiter: patch.kmPerLiter !== null ? patch.kmPerLiter.toFixed(2) : null }
          : {}),
        ...(patch.costPerKm !== undefined ? { costPerKm: patch.costPerKm } : {}),
        ...(patch.resolvedByLogId !== undefined
          ? { resolvedByLogId: patch.resolvedByLogId }
          : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        ...(patch.loggedAt !== undefined ? { loggedAt: patch.loggedAt } : {}),
        updatedAt: patch.updatedAt ?? new Date(),
      })
      .where(eq(fuelLogs.id, id))
      .returning();
    return mapFuelLogRow(rows[0]!);
  }

  async updateMany(
    updates: ReadonlyArray<{ id: string; patch: Partial<FuelLogRecord> }>,
  ): Promise<void> {
    for (const entry of updates) {
      await this.update(entry.id, entry.patch);
    }
  }

  async delete(id: string): Promise<void> {
    await this.db.delete(fuelLogs).where(eq(fuelLogs.id, id));
  }
}
