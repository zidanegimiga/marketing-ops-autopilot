import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../../database/testing/test-database.ts";
import { describeRunQueryContract } from "../../testing/run-query-contract.ts";
import { describeRunRepositoryContract } from "../../testing/run-repository-contract.ts";
import { createPostgresRunRepository } from "./postgres-run-repository.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate();
});

afterAll(async () => {
  await database.drop();
});

describeRunRepositoryContract("postgres", async () => {
  await database.emptyTables();
  return createPostgresRunRepository(database.pool);
});

describeRunQueryContract("postgres", async () => {
  await database.emptyTables();
  return createPostgresRunRepository(database.pool);
});

describe("postgres run repository", () => {
  it("starts one run when the same trigger arrives twice at once", async () => {
    await database.emptyTables();
    const repository = createPostgresRunRepository(database.pool);
    const newRun = {
      workflow: "lead-follow-up",
      triggerKey: "form-submission-77",
      input: { email: "casey@example.com" },
      startedAt: new Date("2026-12-07T15:00:00.000Z"),
    };

    const results = await Promise.all([repository.startRun(newRun), repository.startRun(newRun)]);

    expect(results.map((result) => result.alreadyExisted).sort()).toEqual([false, true]);
    expect(results[0]?.run.id).toBe(results[1]?.run.id);
  });
});
