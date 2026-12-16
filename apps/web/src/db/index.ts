import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema> & { $client: Pool };

const globalForDb = globalThis as unknown as { iotsproutDb?: { url: string; db: Db } };

/**
 * The database, or undefined when DATABASE_URL is unset (accounts and saved projects are
 * then off). One pool per process; dev hot reloads reuse it.
 */
export function getDb(url = process.env.DATABASE_URL): Db | undefined {
  if (!url) return undefined;
  if (globalForDb.iotsproutDb?.url !== url) globalForDb.iotsproutDb = { url, db: createDb(url) };
  return globalForDb.iotsproutDb.db;
}

export function createDb(url: string): Db {
  return drizzle(new Pool({ connectionString: url, max: 10 }), { schema });
}
