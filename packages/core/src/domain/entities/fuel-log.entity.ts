import type { FuelCalculationStatus, LogSource } from '@jejakodo/shared';

export interface FuelLogRecord {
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
  readonly loggedAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
