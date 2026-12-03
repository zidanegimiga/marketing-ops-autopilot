import { ConfigurationError, loadConfiguration } from "./configuration/load-configuration.ts";
import { createDatabasePool } from "./database/create-database-pool.ts";
import {
  migrationsDirectory,
  readMigrationFiles,
  runMigrations,
} from "./database/migrations/run-migrations.ts";

async function migrate(): Promise<void> {
  const { runStore } = loadConfiguration(process.env);
  if (runStore.adapter !== "postgres") {
    console.info(`RUN_STORE is ${runStore.adapter}; there is no database to migrate.`);
    return;
  }

  const pool = createDatabasePool(runStore.database, {
    onIdleConnectionError: (error) =>
      console.warn(`Idle database connection failed: ${error.message}`),
  });
  try {
    const applied = await runMigrations(pool, await readMigrationFiles(migrationsDirectory));
    console.info(
      applied.length === 0
        ? "Database is up to date."
        : `Applied ${applied.length} migration(s):\n${applied.map((name) => `  - ${name}`).join("\n")}`,
    );
  } finally {
    await pool.end();
  }
}

function reportFailure(error: unknown): void {
  const message = error instanceof ConfigurationError ? error.message : describeError(error);
  console.error(`Migration failed.\n${message}`);
  process.exitCode = 1;
}

function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message;
}

migrate().catch(reportFailure);
