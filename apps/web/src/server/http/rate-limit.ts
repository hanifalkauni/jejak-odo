import type { AppContainer } from '@jejakodo/core';
import { AppError, ERROR_CODES } from '@jejakodo/shared';

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

export async function enforceRateLimit(
  container: AppContainer,
  key: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<void> {
  const result = await container.rateLimiter.consume(key, maxRequests, windowSeconds);
  if (!result.allowed) {
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      429,
      'Terlalu banyak permintaan. Silakan coba lagi beberapa saat.',
      { resetAt: result.resetAt.toISOString() },
    );
  }
}
