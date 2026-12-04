import { afterAll, beforeAll } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../../database/testing/test-database.ts";
import { describeLeadReplyRepositoryContract } from "../../testing/lead-reply-repository-contract.ts";
import { createPostgresLeadReplyRepository } from "./postgres-lead-reply-repository.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate();
});

afterAll(async () => {
  await database.drop();
});

describeLeadReplyRepositoryContract("postgres", async () => {
  await database.emptyTables();
  return createPostgresLeadReplyRepository(database.pool);
});
