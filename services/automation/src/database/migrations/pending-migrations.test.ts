import { describe, expect, it } from "vitest";
import {
  isMigrationFileName,
  type MigrationFile,
  pendingMigrations,
} from "./pending-migrations.ts";

function migration(name: string): MigrationFile {
  return { name, sql: `-- ${name}` };
}

describe("pendingMigrations", () => {
  it("returns everything in name order when nothing is applied", () => {
    const pending = pendingMigrations(
      [migration("0002-add-reports.sql"), migration("0001-create-run-log.sql")],
      [],
    );

    expect(pending.map((file) => file.name)).toEqual([
      "0001-create-run-log.sql",
      "0002-add-reports.sql",
    ]);
  });

  it("leaves out migrations already applied", () => {
    const pending = pendingMigrations(
      [migration("0001-create-run-log.sql"), migration("0002-add-reports.sql")],
      ["0001-create-run-log.sql"],
    );

    expect(pending.map((file) => file.name)).toEqual(["0002-add-reports.sql"]);
  });

  it("returns nothing when everything is applied", () => {
    expect(
      pendingMigrations([migration("0001-create-run-log.sql")], ["0001-create-run-log.sql"]),
    ).toEqual([]);
  });

  it("refuses when an applied migration is no longer on disk", () => {
    expect(() =>
      pendingMigrations([migration("0002-add-reports.sql")], ["0001-create-run-log.sql"]),
    ).toThrow("Applied migrations are missing from disk: 0001-create-run-log.sql");
  });
});

describe("isMigrationFileName", () => {
  it.each(["0001-create-run-log.sql", "0012-add-index-2.sql"])("accepts %s", (fileName) => {
    expect(isMigrationFileName(fileName)).toBe(true);
  });

  it.each(["create-run-log.sql", "0001-Create.sql", "0001-notes.md", "1-short.sql"])(
    "rejects %s",
    (fileName) => {
      expect(isMigrationFileName(fileName)).toBe(false);
    },
  );
});
