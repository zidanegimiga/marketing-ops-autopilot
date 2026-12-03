import { readdir, readFile } from "node:fs/promises";
import type { Pool, PoolClient } from "pg";
import {
  isMigrationFileName,
  type MigrationFile,
  pendingMigrations,
} from "./pending-migrations.ts";

// Any fixed number works; every runner must use the same one.
const migrationLockId = 7_412_309;

const createMigrationsTable = `
  create table if not exists schema_migrations (
    name text primary key,
    applied_at timestamptz not null default now()
  )`;

export const migrationsDirectory = new URL("../../../migrations/", import.meta.url);

export async function readMigrationFiles(directory: URL): Promise<MigrationFile[]> {
  const fileNames = (await readdir(directory)).filter(isMigrationFileName);
  return Promise.all(
    fileNames.map(async (name) => ({
      name,
      sql: await readFile(new URL(name, directory), "utf8"),
    })),
  );
}

// Applies pending migrations one transaction each and returns their names.
export async function runMigrations(
  pool: Pool,
  migrations: readonly MigrationFile[],
): Promise<string[]> {
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [migrationLockId]);
    await client.query(createMigrationsTable);
    const pending = pendingMigrations(migrations, await appliedMigrationNames(client));
    for (const migration of pending) {
      await applyMigration(client, migration);
    }
    return pending.map((migration) => migration.name);
  } finally {
    await client.query("select pg_advisory_unlock($1)", [migrationLockId]);
    client.release();
  }
}

async function appliedMigrationNames(client: PoolClient): Promise<string[]> {
  const result = await client.query<{ name: string }>("select name from schema_migrations");
  return result.rows.map((row) => row.name);
}

async function applyMigration(client: PoolClient, migration: MigrationFile): Promise<void> {
  await client.query("begin");
  try {
    await client.query(migration.sql);
    await client.query("insert into schema_migrations (name) values ($1)", [migration.name]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw new Error(`Migration ${migration.name} failed`, { cause: error });
  }
}
