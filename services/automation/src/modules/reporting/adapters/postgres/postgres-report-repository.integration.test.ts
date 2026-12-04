import { afterAll, beforeAll } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../../database/testing/test-database.ts";
import { describeReportRepositoryContract } from "../../testing/report-repository-contract.ts";
import { createPostgresReportRepository } from "./postgres-report-repository.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate();
});

afterAll(async () => {
  await database.drop();
});

describeReportRepositoryContract("postgres", async () => {
  await database.emptyTables();
  return createPostgresReportRepository(database.pool);
});
