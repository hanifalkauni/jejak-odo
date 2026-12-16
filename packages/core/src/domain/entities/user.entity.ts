export interface UserRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly telegramChatId: number | null;
  readonly telegramUsername: string | null;
  readonly defaultVehicleId: string | null;
  readonly timezone: string;
  readonly currency: string;
  readonly distanceUnit: string;
  readonly reminderHour: number;
  readonly anomalyMinKmpl: number;
  readonly anomalyMaxKmpl: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
