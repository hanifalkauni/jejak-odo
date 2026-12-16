import { AppError, ERROR_CODES, type ErrorCode } from '@jejakodo/shared';
import { z } from 'zod';

const uuidSchema = z.string().uuid();

export function parseUuidParam(
  value: string,
  errorCode: ErrorCode = ERROR_CODES.RESOURCE_NOT_FOUND,
  message = 'Resource tidak ditemukan.',
): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(errorCode, 404, message);
  }
  return parsed.data;
}
