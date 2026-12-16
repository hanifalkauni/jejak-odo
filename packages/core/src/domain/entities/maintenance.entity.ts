import type {
  AlertStatus,
  LogSource,
  MaintenanceActionType,
  MaintenanceCategory,
  OilBaseType,
} from '@jejakodo/shared';

export interface MaintenanceItemRecord {
  readonly id: string;
  readonly vehicleId: string;
  readonly name: string;
  readonly category: MaintenanceCategory;
  readonly actionType: MaintenanceActionType;
  readonly currentOilBaseType: OilBaseType | null;
  readonly intervalKm: number | null;
  readonly intervalMonths: number | null;
  readonly intervalOilCycles: number | null;
  readonly oilCyclesSinceLast: number;
  readonly isCustomIntervalLocked: boolean;
  readonly warningKmOverride: number | null;
  readonly warningDaysOverride: number | null;
  readonly lastServiceOdo: number | null;
  readonly lastServiceDate: string | null; // YYYY-MM-DD
  readonly nextDueOdo: number | null;
  readonly nextDueDate: string | null; // YYYY-MM-DD
  readonly lastNotifiedStatus: AlertStatus | null;
  readonly lastNotifiedAt: Date | null;
  readonly isCustom: boolean;
  readonly isActive: boolean;
  readonly snoozedUntil: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ServiceSessionRecord {
  readonly id: string;
  readonly vehicleId: string;
  readonly odometer: number;
  readonly effectiveOdometer: number;
  readonly workshopName: string | null;
  readonly laborCost: number;
  readonly totalCost: number | null;
  readonly notes: string | null;
  readonly servicedAt: Date;
  readonly createdAt: Date;
}

export interface MaintenanceLogRecord {
  readonly id: string;
  readonly maintenanceItemId: string;
  readonly vehicleId: string;
  readonly serviceSessionId: string | null;
  readonly odometer: number;
  readonly effectiveOdometer: number;
  readonly cost: number | null;
  readonly oilBaseType: OilBaseType | null;
  readonly brandOrSpec: string | null;
  readonly notes: string | null;
  readonly source: LogSource;
  readonly servicedAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
