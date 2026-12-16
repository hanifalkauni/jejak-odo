export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  AUTH_UNAUTHORIZED: 'AUTH_UNAUTHORIZED',
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_REFRESH_INVALID: 'AUTH_REFRESH_INVALID',
  CRON_UNAUTHORIZED: 'CRON_UNAUTHORIZED',
  REGISTRATION_DISABLED: 'REGISTRATION_DISABLED',
  VEHICLE_NOT_FOUND: 'VEHICLE_NOT_FOUND',
  RESOURCE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  EMAIL_ALREADY_EXISTS: 'EMAIL_ALREADY_EXISTS',
  TELEGRAM_ALREADY_LINKED: 'TELEGRAM_ALREADY_LINKED',
  TANK_CAPACITY_WARNING: 'TANK_CAPACITY_WARNING',
  ODOMETER_MONOTONIC_VIOLATION: 'ODOMETER_MONOTONIC_VIOLATION',
  INVALID_LINK_TOKEN: 'INVALID_LINK_TOKEN',
  CANNOT_SET_ARCHIVED_DEFAULT: 'CANNOT_SET_ARCHIVED_DEFAULT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface ApiErrorPayload {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export interface ApiErrorResponse {
  error: ApiErrorPayload;
}

export interface ApiPaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface ApiSuccessResponse<T> {
  data: T;
  meta?: ApiPaginationMeta;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    statusCode: number,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}
