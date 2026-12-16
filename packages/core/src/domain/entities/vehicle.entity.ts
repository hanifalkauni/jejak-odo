import type { CoolingType, VehicleType } from '@jejakodo/shared';

export interface VehicleRecord {
  readonly id: string;
  readonly userId: string;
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
  readonly isArchived: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OdometerResetRecord {
  readonly id: string;
  readonly vehicleId: string;
  readonly previousOdometer: number;
  readonly newOdometer: number;
  readonly offsetAdded: number;
  readonly resetAt: Date;
  readonly notes: string | null;
  readonly createdAt: Date;
}

export interface OdometerSnapshot {
  readonly initialOdometer: number;
  readonly currentOdometer: number;
  readonly odometerOffset: number;
  readonly effectiveCurrentOdo: number;
}
