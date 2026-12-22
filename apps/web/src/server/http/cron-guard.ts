import { timingSafeEqual } from 'node:crypto';
import type { AppContainer } from '@jejakodo/core';
import { AppError, ERROR_CODES } from '@jejakodo/shared';

export function assertCronAuthorized(request: Request, container: AppContainer): void {
  const secret = container.env.CRON_SECRET?.trim();
  if (!secret) {
    throw new AppError(
      ERROR_CODES.CRON_UNAUTHORIZED,
      401,
      'CRON_SECRET belum dikonfigurasi pada server.',
    );
  }

  const authHeader = request.headers.get('authorization') ?? '';
  const expected = Buffer.from(`Bearer ${secret}`, 'utf8');
  const received = Buffer.from(authHeader, 'utf8');

  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new AppError(ERROR_CODES.CRON_UNAUTHORIZED, 401, 'Akses cron tidak diizinkan.');
  }
}
