import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createEmbedder } from "../composition/embedder-registry.ts";
import { loadConfiguration } from "../configuration/load-configuration.ts";
import { createDatabasePool } from "../database/create-database-pool.ts";
import { readApprovedPosts } from "../modules/knowledge/adapters/files/read-approved-posts.ts";
import { readSupportKnowledge } from "../modules/knowledge/adapters/files/read-support-knowledge.ts";
import { createPostgresKnowledgeRepository } from "../modules/knowledge/adapters/postgres/postgres-knowledge-repository.ts";
import { createKnowledgeBase } from "../modules/knowledge/application/knowledge-base.ts";
import { createSystemClock } from "../shared/clock.ts";

const usage = `Usage: pnpm knowledge:index [--posts <file>] [--support <file>]

Embeds the past approved posts, and the support policies, FAQs and past
replies, with the embedding model set in .env (EMBEDDINGS) and saves them to
the knowledge base in Postgres. Safe to run again: each document replaces what
was saved before. Run it again after changing the embedding model.`;

const samplePosts = fileURLToPath(
  new URL("../../../../fixtures/knowledge/approved-posts.json", import.meta.url),
);
const sampleSupport = fileURLToPath(
  new URL("../../../../fixtures/knowledge/support.json", import.meta.url),
);

async function index(): Promise<void> {
  const { values } = parseArgs({
    options: {
      posts: { type: "string" },
      support: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.info(usage);
    return;
  }
  const configuration = loadConfiguration(process.env);
  if (configuration.runStore.adapter !== "postgres") {
    throw new Error(
      "RUN_STORE is memory, so there is no knowledge base to keep the index in. Set RUN_STORE=postgres",
    );
  }
  const documents = [
    ...(await readApprovedPosts(values.posts ?? samplePosts)),
    ...(await readSupportKnowledge(values.support ?? sampleSupport)),
  ];
  const embedder = createEmbedder(configuration.embeddings, { fetch });
  const pool = createDatabasePool(configuration.runStore.database, {
    onIdleConnectionError: (error) =>
      console.warn(`Idle database connection failed: ${error.message}`),
  });
  try {
    const knowledge = createKnowledgeBase({
      repository: createPostgresKnowledgeRepository(pool),
      embedder,
      clock: createSystemClock(),
    });
    const added = await knowledge.add(documents);
    console.info(
      `Indexed ${added.documents} documents in ${added.chunks} chunks with ${embedder.provider} ${embedder.model}.`,
    );
  } finally {
    await pool.end();
  }
}

index().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(
    /relation "knowledge_\w+" does not exist/.test(message)
      ? "The knowledge base tables are missing. Run pnpm migrate first."
      : message,
  );
  process.exitCode = 1;
});
