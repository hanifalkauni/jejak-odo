import { and, asc, desc, eq, max, sql, type SQL } from 'drizzle-orm';
import type {
  MaintenanceItemRecord,
  MaintenanceLogRecord,
  ServiceSessionRecord,
} from '../../../../domain/entities/maintenance.entity.js';
import type {
  IMaintenanceRepository,
  MaintenanceLogPageQuery,
} from '../../../../domain/ports/repositories.port.js';
import {
  mapMaintenanceItemRow,
  mapMaintenanceLogRow,
  mapServiceSessionRow,
  type DbExecutor,
} from '../mappers.js';
import { maintenanceItems, maintenanceLogs, serviceSessions } from '../schema.js';

export class PgMaintenanceRepository implements IMaintenanceRepository {
  constructor(private readonly db: DbExecutor) {}

  async findItemsByVehicle(
    vehicleId: string,
    includeInactive = false,
  ): Promise<MaintenanceItemRecord[]> {
    const condition = includeInactive
      ? eq(maintenanceItems.vehicleId, vehicleId)
      : and(eq(maintenanceItems.vehicleId, vehicleId), eq(maintenanceItems.isActive, true));

    const rows = await this.db
      .select()
      .from(maintenanceItems)
      .where(condition)
      .orderBy(asc(maintenanceItems.createdAt));

    return rows.map(mapMaintenanceItemRow);
  }

  async findItemById(id: string): Promise<MaintenanceItemRecord | null> {
    const rows = await this.db
      .select()
      .from(maintenanceItems)
      .where(eq(maintenanceItems.id, id))
      .limit(1);
    return rows[0] ? mapMaintenanceItemRow(rows[0]) : null;
  }

  async createItems(
    items: ReadonlyArray<MaintenanceItemRecord>,
  ): Promise<MaintenanceItemRecord[]> {
    if (items.length === 0) return [];
    const rows = await this.db
      .insert(maintenanceItems)
      .values(
        items.map((item) => ({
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
          lastNotifiedStatus: item.lastNotifiedStatus,
          lastNotifiedAt: item.lastNotifiedAt,
          isCustom: item.isCustom,
          isActive: item.isActive,
          snoozedUntil: item.snoozedUntil,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        })),
      )
      .returning();
    return rows.map(mapMaintenanceItemRow);
  }

  async updateItem(
    id: string,
    patch: Partial<MaintenanceItemRecord>,
  ): Promise<MaintenanceItemRecord> {
    const rows = await this.db
      .update(maintenanceItems)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.actionType !== undefined ? { actionType: patch.actionType } : {}),
        ...(patch.currentOilBaseType !== undefined
          ? { currentOilBaseType: patch.currentOilBaseType }
          : {}),
        ...(patch.intervalKm !== undefined ? { intervalKm: patch.intervalKm } : {}),
        ...(patch.intervalMonths !== undefined ? { intervalMonths: patch.intervalMonths } : {}),
        ...(patch.intervalOilCycles !== undefined
          ? { intervalOilCycles: patch.intervalOilCycles }
          : {}),
        ...(patch.oilCyclesSinceLast !== undefined
          ? { oilCyclesSinceLast: patch.oilCyclesSinceLast }
          : {}),
        ...(patch.isCustomIntervalLocked !== undefined
          ? { isCustomIntervalLocked: patch.isCustomIntervalLocked }
          : {}),
        ...(patch.warningKmOverride !== undefined
          ? { warningKmOverride: patch.warningKmOverride }
          : {}),
        ...(patch.warningDaysOverride !== undefined
          ? { warningDaysOverride: patch.warningDaysOverride }
          : {}),
        ...(patch.lastServiceOdo !== undefined ? { lastServiceOdo: patch.lastServiceOdo } : {}),
        ...(patch.lastServiceDate !== undefined
          ? { lastServiceDate: patch.lastServiceDate }
          : {}),
        ...(patch.nextDueOdo !== undefined ? { nextDueOdo: patch.nextDueOdo } : {}),
        ...(patch.nextDueDate !== undefined ? { nextDueDate: patch.nextDueDate } : {}),
        ...(patch.lastNotifiedStatus !== undefined
          ? { lastNotifiedStatus: patch.lastNotifiedStatus }
          : {}),
        ...(patch.lastNotifiedAt !== undefined ? { lastNotifiedAt: patch.lastNotifiedAt } : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        ...(patch.snoozedUntil !== undefined ? { snoozedUntil: patch.snoozedUntil } : {}),
        updatedAt: patch.updatedAt ?? new Date(),
      })
      .where(eq(maintenanceItems.id, id))
      .returning();
    return mapMaintenanceItemRow(rows[0]!);
  }

  async findLogById(id: string): Promise<MaintenanceLogRecord | null> {
    const rows = await this.db
      .select()
      .from(maintenanceLogs)
      .where(eq(maintenanceLogs.id, id))
      .limit(1);
    return rows[0] ? mapMaintenanceLogRow(rows[0]) : null;
  }

  async findLogsByItem(itemId: string): Promise<MaintenanceLogRecord[]> {
    const rows = await this.db
      .select()
      .from(maintenanceLogs)
      .where(eq(maintenanceLogs.maintenanceItemId, itemId))
      .orderBy(desc(maintenanceLogs.servicedAt), desc(maintenanceLogs.effectiveOdometer));
    return rows.map(mapMaintenanceLogRow);
  }

  async findLogsByVehicle(vehicleId: string): Promise<MaintenanceLogRecord[]> {
    const rows = await this.db
      .select()
      .from(maintenanceLogs)
      .where(eq(maintenanceLogs.vehicleId, vehicleId))
      .orderBy(desc(maintenanceLogs.servicedAt), desc(maintenanceLogs.effectiveOdometer));
    return rows.map(mapMaintenanceLogRow);
  }

  async findPaginatedLogsByVehicle(
    vehicleId: string,
    query: MaintenanceLogPageQuery,
  ): Promise<{ items: MaintenanceLogRecord[]; total: number }> {
    const conditions: SQL[] = [eq(maintenanceLogs.vehicleId, vehicleId)];
    if (query.maintenanceItemId) {
      conditions.push(eq(maintenanceLogs.maintenanceItemId, query.maintenanceItemId));
    }

    const whereClause = and(...conditions);
    const offset = (query.page - 1) * query.limit;

    const [countRows, rows] = await Promise.all([
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(maintenanceLogs)
        .where(whereClause),
      this.db
        .select()
        .from(maintenanceLogs)
        .where(whereClause)
        .orderBy(desc(maintenanceLogs.servicedAt), desc(maintenanceLogs.effectiveOdometer))
        .limit(query.limit)
        .offset(offset),
    ]);

    return {
      items: rows.map(mapMaintenanceLogRow),
      total: countRows[0]?.count ?? 0,
    };
  }

  async findLatestLogByItem(itemId: string): Promise<MaintenanceLogRecord | null> {
    const rows = await this.db
      .select()
      .from(maintenanceLogs)
      .where(eq(maintenanceLogs.maintenanceItemId, itemId))
      .orderBy(desc(maintenanceLogs.servicedAt), desc(maintenanceLogs.effectiveOdometer))
      .limit(1);
    return rows[0] ? mapMaintenanceLogRow(rows[0]) : null;
  }

  async getMaxEffectiveOdometer(vehicleId: string): Promise<number | null> {
    const rows = await this.db
      .select({ maxOdo: max(maintenanceLogs.effectiveOdometer) })
      .from(maintenanceLogs)
      .where(eq(maintenanceLogs.vehicleId, vehicleId));
    return rows[0]?.maxOdo ?? null;
  }

  async findSessionsByVehicle(vehicleId: string): Promise<ServiceSessionRecord[]> {
    const rows = await this.db
      .select()
      .from(serviceSessions)
      .where(eq(serviceSessions.vehicleId, vehicleId))
      .orderBy(desc(serviceSessions.servicedAt), desc(serviceSessions.createdAt));
    return rows.map(mapServiceSessionRow);
  }

  async createSession(session: ServiceSessionRecord): Promise<ServiceSessionRecord> {
    const rows = await this.db
      .insert(serviceSessions)
      .values({
        id: session.id,
        vehicleId: session.vehicleId,
        odometer: session.odometer,
        effectiveOdometer: session.effectiveOdometer,
        workshopName: session.workshopName,
        laborCost: session.laborCost,
        totalCost: session.totalCost,
        notes: session.notes,
        servicedAt: session.servicedAt,
        createdAt: session.createdAt,
      })
      .returning();
    return mapServiceSessionRow(rows[0]!);
  }

  async createLog(log: MaintenanceLogRecord): Promise<MaintenanceLogRecord> {
    const rows = await this.db
      .insert(maintenanceLogs)
      .values({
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
        servicedAt: log.servicedAt,
        createdAt: log.createdAt,
        updatedAt: log.updatedAt,
      })
      .returning();
    return mapMaintenanceLogRow(rows[0]!);
  }

  async updateLog(
    id: string,
    patch: Partial<MaintenanceLogRecord>,
  ): Promise<MaintenanceLogRecord> {
    const rows = await this.db
      .update(maintenanceLogs)
      .set({
        ...(patch.odometer !== undefined ? { odometer: patch.odometer } : {}),
        ...(patch.effectiveOdometer !== undefined
          ? { effectiveOdometer: patch.effectiveOdometer }
          : {}),
        ...(patch.cost !== undefined ? { cost: patch.cost } : {}),
        ...(patch.oilBaseType !== undefined ? { oilBaseType: patch.oilBaseType } : {}),
        ...(patch.brandOrSpec !== undefined ? { brandOrSpec: patch.brandOrSpec } : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        ...(patch.servicedAt !== undefined ? { servicedAt: patch.servicedAt } : {}),
        updatedAt: patch.updatedAt ?? new Date(),
      })
      .where(eq(maintenanceLogs.id, id))
      .returning();
    return mapMaintenanceLogRow(rows[0]!);
  }

  async deleteLog(id: string): Promise<void> {
    await this.db.delete(maintenanceLogs).where(eq(maintenanceLogs.id, id));
  }
}
