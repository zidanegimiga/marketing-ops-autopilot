import { afterAll, beforeAll } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../../database/testing/test-database.ts";
import { describeContentDraftRepositoryContract } from "../../testing/content-draft-repository-contract.ts";
import { createPostgresContentDraftRepository } from "./postgres-content-draft-repository.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate();
});

afterAll(async () => {
  await database.drop();
});

describeContentDraftRepositoryContract("postgres", async () => {
  await database.emptyTables();
  return createPostgresContentDraftRepository(database.pool);
});
