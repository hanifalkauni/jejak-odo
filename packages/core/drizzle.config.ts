import { defineConfig } from 'drizzle-kit';

const directUrl =
  process.env.DIRECT_DATABASE_URL ??
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.DATABASE_URL;

export default defineConfig({
  schema: './src/infrastructure/database/pg/schema.ts',
  out: './src/infrastructure/database/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: directUrl ?? 'postgres://localhost:5432/jejakodo',
  },
});
