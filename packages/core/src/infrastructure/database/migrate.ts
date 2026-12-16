import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNeonPool } from './pg/client.js';

async function main(): Promise<void> {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const rootEnvPath = resolve(currentDir, '../../../../.env');
  if (existsSync(rootEnvPath) && !process.env.DATABASE_URL && !process.env.DIRECT_DATABASE_URL) {
    process.loadEnvFile(rootEnvPath);
  }

  const directUrl =
    process.env.DIRECT_DATABASE_URL ??
    process.env.DATABASE_URL_UNPOOLED ??
    process.env.DATABASE_URL;

  if (!directUrl) {
    throw new Error('DIRECT_DATABASE_URL, DATABASE_URL_UNPOOLED, atau DATABASE_URL wajib diisi');
  }

  const sqlPath = resolve(currentDir, 'migrations/0001_initial_schema.sql');
  const migrationSql = await readFile(sqlPath, 'utf8');

  const pool = createNeonPool(directUrl);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TABLE IF NOT EXISTS _jejakodo_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const existing = await client.query<{ id: string }>(
      'SELECT id FROM _jejakodo_migrations WHERE id = $1',
      ['0001_initial_schema.sql'],
    );
    if (existing.rowCount === 0) {
      await client.query(migrationSql);
      await client.query('INSERT INTO _jejakodo_migrations (id) VALUES ($1)', [
        '0001_initial_schema.sql',
      ]);
      console.log('Applied migration 0001_initial_schema.sql');
    } else {
      console.log('Migration 0001_initial_schema.sql already applied');
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error);
  process.exit(1);
});
