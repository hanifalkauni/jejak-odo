import type {
  AlertStatus,
  CoolingType,
  FuelCalculationStatus,
  LogSource,
  MaintenanceActionType,
  MaintenanceCategory,
  NotificationChannel,
  OilBaseType,
  TelegramFlowType,
  VehicleType,
} from '@jejakodo/shared';
import type { FuelLogRecord } from '../../../domain/entities/fuel-log.entity.js';
import type {
  MaintenanceItemRecord,
  MaintenanceLogRecord,
  ServiceSessionRecord,
} from '../../../domain/entities/maintenance.entity.js';
import type { UserRecord } from '../../../domain/entities/user.entity.js';
import type { OdometerResetRecord, VehicleRecord } from '../../../domain/entities/vehicle.entity.js';
import type {
  NotificationLogRecord,
  RefreshTokenRecord,
  TelegramLinkTokenRecord,
  TelegramSessionRecord,
} from '../../../domain/ports/repositories.port.js';
import type { JejakOdoDb } from './client.js';
import {
  fuelLogs,
  maintenanceItems,
  maintenanceLogs,
  notificationLogs,
  odometerResets,
  refreshTokens,
  serviceSessions,
  telegramLinkTokens,
  telegramSessions,
  users,
  vehicles,
} from './schema.js';

export type DbExecutor = Pick<JejakOdoDb, 'select' | 'insert' | 'update' | 'delete' | 'execute'>;

export function toNum(value: string | number): number {
  return typeof value === 'number' ? value : Number(value);
}

export function toNullableNum(value: string | number | null): number | null {
  if (value === null || value === undefined) return null;
  return toNum(value);
}

export function mapUserRow(row: typeof users.$inferSelect): UserRecord {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.passwordHash,
    telegramChatId: row.telegramChatId,
    telegramUsername: row.telegramUsername,
    defaultVehicleId: row.defaultVehicleId,
    timezone: row.timezone,
    currency: row.currency,
    distanceUnit: row.distanceUnit,
    reminderHour: row.reminderHour,
    anomalyMinKmpl: row.anomalyMinKmpl,
    anomalyMaxKmpl: row.anomalyMaxKmpl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapRefreshTokenRow(row: typeof refreshTokens.$inferSelect): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.userId,
    tokenHash: row.tokenHash,
    userAgent: row.userAgent,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

export function mapTelegramLinkTokenRow(
  row: typeof telegramLinkTokens.$inferSelect,
): TelegramLinkTokenRecord {
  return {
    id: row.id,
    userId: row.userId,
    tokenHash: row.tokenHash,
    shortCodeHash: row.shortCodeHash,
    expiresAt: row.expiresAt,
    usedAt: row.usedAt,
    createdAt: row.createdAt,
  };
}

export function mapVehicleRow(row: typeof vehicles.$inferSelect): VehicleRecord {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    brand: row.brand,
    model: row.model,
    year: row.year,
    plateNumber: row.plateNumber,
    type: row.type as VehicleType,
    coolingType: row.coolingType as CoolingType,
    tankCapacity: toNum(row.tankCapacity),
    initialOdometer: row.initialOdometer,
    currentOdometer: row.currentOdometer,
    odometerOffset: row.odometerOffset,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapOdometerResetRow(row: typeof odometerResets.$inferSelect): OdometerResetRecord {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    previousOdometer: row.previousOdometer,
    newOdometer: row.newOdometer,
    offsetAdded: row.offsetAdded,
    resetAt: row.resetAt,
    notes: row.notes,
    createdAt: row.createdAt,
  };
}

export function mapFuelLogRow(row: typeof fuelLogs.$inferSelect): FuelLogRecord {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    odometer: row.odometer,
    effectiveOdometer: row.effectiveOdometer,
    liters: toNum(row.liters),
    totalCost: row.totalCost,
    pricePerLiter: row.pricePerLiter,
    fuelType: row.fuelType,
    isFull: row.isFull,
    isReserveMarker: row.isReserveMarker,
    missedPrevious: row.missedPrevious,
    calculationStatus: row.calculationStatus as FuelCalculationStatus,
    kmPerLiter: toNullableNum(row.kmPerLiter),
    costPerKm: row.costPerKm,
    resolvedByLogId: row.resolvedByLogId,
    source: row.source as LogSource,
    notes: row.notes,
    loggedAt: row.loggedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapMaintenanceItemRow(
  row: typeof maintenanceItems.$inferSelect,
): MaintenanceItemRecord {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    name: row.name,
    category: row.category as MaintenanceCategory,
    actionType: row.actionType as MaintenanceActionType,
    currentOilBaseType: row.currentOilBaseType as OilBaseType | null,
    intervalKm: row.intervalKm,
    intervalMonths: row.intervalMonths,
    intervalOilCycles: row.intervalOilCycles,
    oilCyclesSinceLast: row.oilCyclesSinceLast,
    isCustomIntervalLocked: row.isCustomIntervalLocked,
    warningKmOverride: row.warningKmOverride,
    warningDaysOverride: row.warningDaysOverride,
    lastServiceOdo: row.lastServiceOdo,
    lastServiceDate: row.lastServiceDate,
    nextDueOdo: row.nextDueOdo,
    nextDueDate: row.nextDueDate,
    lastNotifiedStatus: row.lastNotifiedStatus as AlertStatus | null,
    lastNotifiedAt: row.lastNotifiedAt,
    isCustom: row.isCustom,
    isActive: row.isActive,
    snoozedUntil: row.snoozedUntil,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapServiceSessionRow(
  row: typeof serviceSessions.$inferSelect,
): ServiceSessionRecord {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    odometer: row.odometer,
    effectiveOdometer: row.effectiveOdometer,
    workshopName: row.workshopName,
    laborCost: row.laborCost,
    totalCost: row.totalCost,
    notes: row.notes,
    servicedAt: row.servicedAt,
    createdAt: row.createdAt,
  };
}

export function mapMaintenanceLogRow(
  row: typeof maintenanceLogs.$inferSelect,
): MaintenanceLogRecord {
  return {
    id: row.id,
    maintenanceItemId: row.maintenanceItemId,
    vehicleId: row.vehicleId,
    serviceSessionId: row.serviceSessionId,
    odometer: row.odometer,
    effectiveOdometer: row.effectiveOdometer,
    cost: row.cost,
    oilBaseType: row.oilBaseType as OilBaseType | null,
    brandOrSpec: row.brandOrSpec,
    notes: row.notes,
    source: row.source as LogSource,
    servicedAt: row.servicedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapNotificationLogRow(
  row: typeof notificationLogs.$inferSelect,
): NotificationLogRecord {
  return {
    id: row.id,
    userId: row.userId,
    vehicleId: row.vehicleId,
    maintenanceItemId: row.maintenanceItemId,
    channel: row.channel as NotificationChannel,
    statusSent: row.statusSent as AlertStatus,
    sentAt: row.sentAt,
  };
}

export function mapTelegramSessionRow(
  row: typeof telegramSessions.$inferSelect,
): TelegramSessionRecord {
  return {
    telegramChatId: row.telegramChatId,
    userId: row.userId,
    flowType: row.flowType as TelegramFlowType,
    step: row.step,
    payloadJson: (row.payloadJson ?? {}) as Record<string, unknown>,
    expiresAt: row.expiresAt,
    updatedAt: row.updatedAt,
  };
}
