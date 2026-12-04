import pg from "pg";
import type { DatabaseConfiguration } from "../configuration/configuration-schema.ts";

export interface DatabasePoolOptions {
  // An idle connection can fail at any time, for example when Postgres
  // restarts. Without a handler the pool's error event stops the process.
  readonly onIdleConnectionError: (error: Error) => void;
  // Postgres schema to use instead of public. Integration tests set this.
  readonly schema?: string;
}

export function createDatabasePool(
  database: DatabaseConfiguration,
  options: DatabasePoolOptions,
): pg.Pool {
  const pool = new pg.Pool({
    connectionString: database.url,
    max: database.poolSize,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    ...(options.schema === undefined ? {} : { options: `-c search_path=${options.schema},public` }),
  });
  pool.on("error", options.onIdleConnectionError);
  return pool;
}
