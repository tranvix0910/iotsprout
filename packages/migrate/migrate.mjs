#!/usr/bin/env node
// Applies the migrations in MIGRATIONS_DIR (default: apps/web/drizzle) to DATABASE_URL and
// records them the same way drizzle-kit does, so either tool can run them. Already applied
// migrations are skipped; each one runs in a transaction.
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set.");
  process.exit(1);
}
const migrationsFolder =
  process.env.MIGRATIONS_DIR ?? fileURLToPath(new URL("../../apps/web/drizzle", import.meta.url));
const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder });
  console.log(`Migrations in ${migrationsFolder} applied.`);
} finally {
  await pool.end();
}
