import { Pool } from '@neondatabase/serverless';
import { drizzle, type NeonDatabase } from 'drizzle-orm/neon-serverless';
import { schema } from './schema.js';

export type JejakOdoDb = NeonDatabase<typeof schema>;

export function createNeonPool(databaseUrl: string): Pool {
  return new Pool({
    connectionString: databaseUrl,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
}

export function createDb(pool: Pool): JejakOdoDb {
  return drizzle(pool, { schema });
}
