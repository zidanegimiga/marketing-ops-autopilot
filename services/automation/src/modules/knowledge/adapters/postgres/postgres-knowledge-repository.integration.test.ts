import { afterAll, beforeAll } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../../database/testing/test-database.ts";
import { describeKnowledgeRepositoryContract } from "../../testing/knowledge-repository-contract.ts";
import { createPostgresKnowledgeRepository } from "./postgres-knowledge-repository.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate();
});

afterAll(async () => {
  await database.drop();
});

describeKnowledgeRepositoryContract("postgres", async () => {
  await database.emptyTables();
  return createPostgresKnowledgeRepository(database.pool);
});
