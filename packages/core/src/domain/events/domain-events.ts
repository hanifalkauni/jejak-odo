export type DomainEvent =
  | { type: 'FuelLogRecorded'; vehicleId: string; fuelLogId: string; userId: string }
  | { type: 'FuelLogMutated'; vehicleId: string; affectedFromOdo: number; userId: string }
  | {
      type: 'ServiceLogRecorded';
      vehicleId: string;
      maintenanceItemId: string;
      isOilChange: boolean;
    }
  | { type: 'OdometerResetRecorded'; vehicleId: string; offsetAdded: number };

export interface IDomainEventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe<T extends DomainEvent['type']>(
    eventType: T,
    handler: (event: Extract<DomainEvent, { type: T }>) => Promise<void>,
  ): void;
}
