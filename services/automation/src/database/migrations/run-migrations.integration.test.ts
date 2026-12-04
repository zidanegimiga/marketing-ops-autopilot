import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../testing/test-database.ts";
import { migrationsDirectory, readMigrationFiles, runMigrations } from "./run-migrations.ts";

const migrationsOnDisk = [
  "0001-create-run-log.sql",
  "0002-create-lead-replies.sql",
  "0003-index-runs-for-console.sql",
  "0004-create-weekly-reports.sql",
  "0005-create-knowledge-base.sql",
  "0006-create-content-drafts.sql",
  "0007-schedule-content-drafts.sql",
  "0008-create-feedback-items.sql",
  "0009-record-feedback-responses.sql",
];

describe("runMigrations against Postgres", () => {
  let database: TestDatabase;

  beforeEach(async () => {
    database = await createTestDatabase();
  });

  afterEach(async () => {
    await database.drop();
  });

  async function tablesInSchema(): Promise<string[]> {
    const result = await database.pool.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = $1 order by tablename",
      [database.schema],
    );
    return result.rows.map((row) => row.tablename);
  }

  it("applies every migration on disk to an empty schema", async () => {
    const applied = await database.migrate();

    expect(applied).toEqual(migrationsOnDisk);
    expect(await tablesInSchema()).toEqual([
      "content_drafts",
      "feedback_items",
      "knowledge_chunks",
      "knowledge_documents",
      "lead_replies",
      "run_steps",
      "runs",
      "schema_migrations",
      "weekly_report_rows",
      "weekly_reports",
    ]);
  });

  it("applies nothing the second time", async () => {
    await database.migrate();

    await expect(database.migrate()).resolves.toEqual([]);
  });

  it("applies each migration once when two runners start together", async () => {
    const migrations = await readMigrationFiles(migrationsDirectory);

    const [first, second] = await Promise.all([
      runMigrations(database.pool, migrations),
      runMigrations(database.pool, migrations),
    ]);

    expect([...first, ...second].sort()).toEqual(migrationsOnDisk);
  });

  it("rolls back a failing migration and records nothing", async () => {
    const broken = [
      { name: "0001-create-notes.sql", sql: "create table notes (id int); select * from missing" },
    ];

    await expect(runMigrations(database.pool, broken)).rejects.toThrow(
      "Migration 0001-create-notes.sql failed",
    );

    expect(await tablesInSchema()).toEqual(["schema_migrations"]);
  });
});
