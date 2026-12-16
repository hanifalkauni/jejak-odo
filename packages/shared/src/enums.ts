export const VEHICLE_TYPES = ['MATIC', 'BEBEK', 'SPORT_MANUAL', 'ELECTRIC'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const COOLING_TYPES = ['AIR_COOLED', 'LIQUID_COOLED'] as const;
export type CoolingType = (typeof COOLING_TYPES)[number];

export const FUEL_CALCULATION_STATUSES = [
  'BASELINE',
  'CALCULATED',
  'ACCUMULATING',
  'ESTIMATED',
  'VOID_CHAIN',
] as const;
export type FuelCalculationStatus = (typeof FUEL_CALCULATION_STATUSES)[number];

export const LOG_SOURCES = ['WEB', 'TELEGRAM'] as const;
export type LogSource = (typeof LOG_SOURCES)[number];

export const MAINTENANCE_CATEGORIES = ['OIL', 'PART', 'GENERAL'] as const;
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];

export const MAINTENANCE_ACTION_TYPES = ['REPLACE', 'SERVICE'] as const;
export type MaintenanceActionType = (typeof MAINTENANCE_ACTION_TYPES)[number];

export const OIL_BASE_TYPES = [
  'MINERAL',
  'SEMI_SYNTHETIC',
  'FULL_SYNTHETIC',
  'CUSTOM',
] as const;
export type OilBaseType = (typeof OIL_BASE_TYPES)[number];

export const HEALTH_STATUSES = [
  'UNINITIALIZED',
  'OK',
  'WARNING',
  'DUE',
  'OVERDUE',
] as const;
export type HealthStatus = (typeof HEALTH_STATUSES)[number];

export const ALERT_STATUSES = ['WARNING', 'DUE', 'OVERDUE'] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export const NOTIFICATION_CHANNELS = ['TELEGRAM', 'WEB'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const TELEGRAM_FLOW_TYPES = ['BENSIN', 'OLI', 'SERVIS', 'UNDO', 'UNLINK'] as const;
export type TelegramFlowType = (typeof TELEGRAM_FLOW_TYPES)[number];

export interface OilPreset {
  readonly intervalKm: number | null;
  readonly intervalMonths: number | null;
}

export const OIL_PRESETS: Record<OilBaseType, OilPreset> = {
  MINERAL: { intervalKm: 1500, intervalMonths: 2 },
  SEMI_SYNTHETIC: { intervalKm: 2500, intervalMonths: 3 },
  FULL_SYNTHETIC: { intervalKm: 3500, intervalMonths: 5 },
  CUSTOM: { intervalKm: null, intervalMonths: null },
};
