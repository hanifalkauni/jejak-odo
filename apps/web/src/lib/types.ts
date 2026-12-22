import type {
  AlertStatus,
  CoolingType,
  ErrorCode,
  FuelCalculationStatus,
  HealthStatus,
  LogSource,
  MaintenanceActionType,
  MaintenanceCategory,
  OilBaseType,
  VehicleType,
} from '@jejakodo/shared';

export interface PaginationMeta {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
}

export interface PaginatedResult<T> {
  readonly items: T[];
  readonly meta: PaginationMeta;
}

export interface UserProfileDto {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly defaultVehicleId: string | null;
  readonly timezone: string;
  readonly currency: string;
  readonly distanceUnit: string;
  readonly reminderHour: number;
  readonly anomalyMinKmpl: number;
  readonly anomalyMaxKmpl: number;
  readonly telegramLinked: boolean;
  readonly telegramUsername: string | null;
}

export interface PublicUserSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly defaultVehicleId: string | null;
  readonly timezone: string;
}

export interface AuthSessionResponse {
  readonly accessToken: string;
  readonly user: PublicUserSummaryDto;
}

export interface TelegramStatusDto {
  readonly linked: boolean;
  readonly telegramUsername: string | null;
  readonly telegramChatIdMasked: string | null;
}

export interface TelegramLinkTokenDto {
  readonly deepLinkUrl: string;
  readonly shortCode: string;
  readonly expiresAt: string;
}

export interface VehicleDto {
  readonly id: string;
  readonly name: string;
  readonly brand: string;
  readonly model: string;
  readonly year: number;
  readonly plateNumber: string | null;
  readonly type: VehicleType;
  readonly coolingType: CoolingType;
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

export interface CreateVehicleResponse {
  readonly vehicle: VehicleDto;
  readonly seededItemsCount: number;
}

export interface OdometerResetDto {
  readonly id: string;
  readonly vehicleId: string;
  readonly previousOdometer: number;
  readonly newOdometer: number;
  readonly offsetAdded: number;
  readonly resetAt: string;
  readonly notes: string | null;
  readonly createdAt: string;
}

export interface RecordOdometerResetResponse {
  readonly reset: OdometerResetDto;
  readonly vehicle: {
    readonly id: string;
    readonly currentOdometer: number;
    readonly odometerOffset: number;
    readonly effectiveCurrentOdo: number;
  };
}

export interface FuelLogDto {
  readonly id: string;
  readonly vehicleId: string;
  readonly odometer: number;
  readonly effectiveOdometer: number;
  readonly liters: number;
  readonly totalCost: number | null;
  readonly pricePerLiter: number | null;
  readonly fuelType: string | null;
  readonly isFull: boolean;
  readonly isReserveMarker: boolean;
  readonly missedPrevious: boolean;
  readonly calculationStatus: FuelCalculationStatus;
  readonly kmPerLiter: number | null;
  readonly costPerKm: number | null;
  readonly resolvedByLogId: string | null;
  readonly source: LogSource;
  readonly notes: string | null;
  readonly loggedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ReactiveReminderDto {
  readonly maintenanceItemId: string;
  readonly itemName: string;
  readonly status: AlertStatus;
  readonly kmRemaining: number | null;
  readonly daysRemaining: number | null;
  readonly nextDueOdo: number | null;
  readonly nextDueDate: string | null;
}

export interface RecordFuelLogResponse {
  readonly fuelLog: FuelLogDto;
  readonly distanceTraveled: number | null;
  readonly warnings: Array<'CONSUMPTION_ANOMALY'>;
  readonly reactiveReminders: ReactiveReminderDto[];
}

export interface MaintenanceItemDto {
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

export interface MaintenanceLogDto {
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
  readonly servicedAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface RecordMaintenanceLogResponse {
  readonly log: MaintenanceLogDto;
  readonly item: MaintenanceItemDto;
}

export interface ServiceSessionLogSummaryDto {
  readonly id: string;
  readonly maintenanceItemId: string;
  readonly itemName: string;
  readonly cost: number | null;
  readonly oilBaseType: OilBaseType | null;
  readonly brandOrSpec: string | null;
}

export interface ServiceSessionDto {
  readonly id: string;
  readonly vehicleId: string;
  readonly odometer: number;
  readonly effectiveOdometer: number;
  readonly workshopName: string | null;
  readonly laborCost: number;
  readonly totalCost: number | null;
  readonly notes: string | null;
  readonly servicedAt: string;
  readonly createdAt: string;
  readonly logs: ServiceSessionLogSummaryDto[];
}

export interface RecordServiceSessionResponse {
  readonly session: ServiceSessionDto;
  readonly logs: MaintenanceLogDto[];
  readonly items: MaintenanceItemDto[];
}

export interface DashboardMaintenanceSummaryItemDto {
  readonly maintenanceItemId: string;
  readonly name: string;
  readonly category: string;
  readonly status: HealthStatus;
  readonly kmRemaining: number | null;
  readonly daysRemaining: number | null;
  readonly nextDueOdo: number | null;
  readonly nextDueDate: string | null;
  readonly isSnoozed: boolean;
}

export interface DashboardDto {
  readonly vehicle: {
    readonly id: string;
    readonly name: string;
    readonly brand: string;
    readonly model: string;
    readonly currentOdometer: number;
    readonly effectiveCurrentOdo: number;
  };
  readonly fuelMetrics: {
    readonly actual: {
      readonly overallAvgKmpl: number | null;
      readonly last30DaysAvgKmpl: number | null;
      readonly lastFillKmpl: number | null;
      readonly avgCostPerKm: number | null;
    };
    readonly estimated: {
      readonly overallAvgKmpl: number | null;
    };
  };
  readonly monthlySummary: {
    readonly month: string;
    readonly totalFuelLiters: number;
    readonly totalFuelCost: number;
    readonly totalMaintenanceCost: number;
    readonly totalSpend: number;
  };
  readonly topMaintenanceAlerts: DashboardMaintenanceSummaryItemDto[];
}

export interface ApiErrorPayloadDto {
  readonly code: ErrorCode;
  readonly message: string;
  readonly details?: Record<string, unknown>;
}

export interface FuelTrendPointDto {
  readonly logId: string;
  readonly loggedAt: string;
  readonly dateLabel: string;
  readonly odometer: number;
  readonly effectiveOdometer: number;
  readonly liters: number;
  readonly kmPerLiter: number;
  readonly costPerKm: number | null;
  readonly status: 'CALCULATED' | 'ESTIMATED';
}

export interface FuelTrendDto {
  readonly range: '30d' | '90d' | '1y' | 'all';
  readonly points: FuelTrendPointDto[];
  readonly summary: {
    readonly actualAvgKmpl: number | null;
    readonly actualMinKmpl: number | null;
    readonly actualMaxKmpl: number | null;
    readonly actualCount: number;
    readonly avgCostPerKm: number | null;
    readonly estimatedAvgKmpl: number | null;
    readonly estimatedCount: number;
  };
}

export interface MonthlyExpenseBucketDto {
  readonly month: string;
  readonly fuelCost: number;
  readonly fuelLiters: number;
  readonly maintenanceCost: number;
  readonly totalCost: number;
}

export interface ExpensesAnalyticsDto {
  readonly months: number;
  readonly monthly: MonthlyExpenseBucketDto[];
  readonly tcoTotal: number;
  readonly tco: {
    readonly fuelCost: number;
    readonly maintenanceCost: number;
    readonly totalCost: number;
    readonly totalLiters: number;
    readonly totalTrackedDistanceKm: number;
    readonly costPerKm: number | null;
  };
}
