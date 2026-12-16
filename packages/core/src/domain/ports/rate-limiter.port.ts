export interface RateLimitResult {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly resetAt: Date;
}

export interface IRateLimiter {
  consume(key: string, maxRequests: number, windowSeconds: number): Promise<RateLimitResult>;
}
