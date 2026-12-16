import { z } from 'zod';

const booleanEnvSchema = z
  .enum(['true', 'false', '1', '0'])
  .transform((val) => val === 'true' || val === '1');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_PUBLIC_URL: z.string().url().default('http://localhost:3000'),
  REGISTRATION_ENABLED: booleanEnvSchema.default('true'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL wajib diisi'),
  DIRECT_DATABASE_URL: z.string().min(1).optional(),
  DATABASE_URL_UNPOOLED: z.string().min(1).optional(),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET minimal 32 karakter'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  COOKIE_SECURE: booleanEnvSchema.default('true'),

  TELEGRAM_MODE: z.enum(['webhook', 'polling']).default('webhook'),
  TELEGRAM_BOT_TOKEN: z.string().min(1).optional(),
  TELEGRAM_BOT_USERNAME: z.string().min(1).default('JejakOdoBot'),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(32).optional(),

  CRON_SECRET: z.string().min(32).optional(),
  RATE_LIMIT_STORE: z.enum(['postgres', 'upstash']).default('postgres'),
});

export type AppEnv = z.infer<typeof envSchema> & {
  resolvedDirectDatabaseUrl: string;
};

export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  const parsed = envSchema.parse(rawEnv);
  const resolvedDirectDatabaseUrl =
    parsed.DIRECT_DATABASE_URL ?? parsed.DATABASE_URL_UNPOOLED ?? parsed.DATABASE_URL;

  return {
    ...parsed,
    resolvedDirectDatabaseUrl,
  };
}
