import "server-only";
import { Pool, type QueryResultRow } from "pg";
import { SCHEMA_SQL } from "./schema";

declare global {
  var __nrPool: Pool | undefined;
  var __nrSchemaReady: Promise<void> | undefined;
}

function getPool(): Pool {
  if (!globalThis.__nrPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString || /@HOST\b|USER:PASSWORD/.test(connectionString)) {
      throw new Error(
        "Database not set up: put your real PostgreSQL connection string (e.g. from neon.tech) in DATABASE_URL in .env.local, then restart the app.",
      );
    }
    const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
    globalThis.__nrPool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX ?? 5),
      ssl: isLocal || /sslmode=disable/.test(connectionString) ? false : { rejectUnauthorized: false },
    });
  }
  return globalThis.__nrPool;
}

/** Creates tables on first use, so a fresh database works without a manual migration step. */
function ensureSchema(): Promise<void> {
  if (!globalThis.__nrSchemaReady) {
    globalThis.__nrSchemaReady = getPool()
      .query(SCHEMA_SQL)
      .then(() => undefined)
      .catch((err) => {
        globalThis.__nrSchemaReady = undefined;
        throw err;
      });
  }
  return globalThis.__nrSchemaReady;
}

export async function sql<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  await ensureSchema();
  const res = await getPool().query<T>(text, params);
  return res.rows;
}

export async function one<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await sql<T>(text, params);
  return rows[0] ?? null;
}
