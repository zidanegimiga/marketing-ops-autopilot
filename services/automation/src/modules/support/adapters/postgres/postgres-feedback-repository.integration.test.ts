import { afterAll, beforeAll } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../../database/testing/test-database.ts";
import { describeFeedbackRepositoryContract } from "../../testing/feedback-repository-contract.ts";
import { createPostgresFeedbackRepository } from "./postgres-feedback-repository.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate();
});

afterAll(async () => {
  await database.drop();
});

describeFeedbackRepositoryContract("postgres", async () => {
  await database.emptyTables();
  return createPostgresFeedbackRepository(database.pool);
});
