import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { createDatabasePool } from "../create-database-pool.ts";
import {
  migrationsDirectory,
  readMigrationFiles,
  runMigrations,
} from "../migrations/run-migrations.ts";

export interface TestDatabase {
  readonly pool: Pool;
  readonly schema: string;
  migrate(): Promise<string[]>;
  emptyTables(): Promise<void>;
  drop(): Promise<void>;
}

function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Integration tests need TEST_DATABASE_URL or DATABASE_URL in .env, and Postgres running (pnpm db:up).",
    );
  }
  return url;
}

// A schema of its own for one test file: created empty, dropped afterwards.
export async function createTestDatabase(): Promise<TestDatabase> {
  const schema = `test_${randomUUID().replaceAll("-", "")}`;
  const pool = createDatabasePool(
    { url: testDatabaseUrl(), poolSize: 4 },
    {
      schema,
      onIdleConnectionError: (error) =>
        console.warn(`Test database connection failed: ${error.message}`),
    },
  );
  await pool.query(`create schema ${schema}`);

  return {
    pool,
    schema,
    async migrate() {
      return runMigrations(pool, await readMigrationFiles(migrationsDirectory));
    },
    async emptyTables() {
      const result = await pool.query<{ tablename: string }>(
        "select tablename from pg_tables where schemaname = $1 and tablename <> 'schema_migrations'",
        [schema],
      );
      const tables = result.rows.map((row) => row.tablename);
      if (tables.length > 0) {
        await pool.query(`truncate ${tables.join(", ")} cascade`);
      }
    },
    async drop() {
      await pool.query(`drop schema ${schema} cascade`);
      await pool.end();
    },
  };
}
