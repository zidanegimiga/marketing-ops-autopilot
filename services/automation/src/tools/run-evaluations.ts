import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createEmbedder } from "../composition/embedder-registry.ts";
import { createEvaluationDefinitions } from "../composition/evaluation-definitions.ts";
import { createModelProvider } from "../composition/model-provider-registry.ts";
import {
  loadEmbeddingConfiguration,
  loadModelConfiguration,
} from "../configuration/load-configuration.ts";
import { readEvaluationFixtures } from "../modules/evaluations/adapters/files/read-evaluation-fixtures.ts";
import { formatEvaluationReport } from "../modules/evaluations/application/format-evaluation-report.ts";
import { runEvaluation } from "../modules/evaluations/application/run-evaluation.ts";
import { readApprovedPosts } from "../modules/knowledge/adapters/files/read-approved-posts.ts";
import { readSupportKnowledge } from "../modules/knowledge/adapters/files/read-support-knowledge.ts";
import { createGenerateStructured } from "../modules/models/application/generate-structured.ts";
import { createSystemClock } from "../shared/clock.ts";

const usage = `Usage: pnpm evaluate [evaluation ...]

Runs the evaluations in fixtures/evaluations against the model set in .env
(MODEL_PROVIDER, OLLAMA_MODEL), with knowledge retrieval on the embedding model
(EMBEDDINGS, OLLAMA_EMBEDDING_MODEL), and exits non-zero if any falls below its
threshold. With names, runs only those evaluations.`;

const fixturesDirectory = fileURLToPath(
  new URL("../../../../fixtures/evaluations", import.meta.url),
);
const approvedPostsFile = fileURLToPath(
  new URL("../../../../fixtures/knowledge/approved-posts.json", import.meta.url),
);
const supportFile = fileURLToPath(
  new URL("../../../../fixtures/knowledge/support.json", import.meta.url),
);

async function evaluate(): Promise<void> {
  const { positionals: selected, values } = parseArgs({
    allowPositionals: true,
    options: { help: { type: "boolean" } },
  });
  if (values.help) {
    console.info(usage);
    return;
  }

  const modelConfiguration = loadModelConfiguration(process.env);
  const provider = createModelProvider(modelConfiguration, { fetch });
  const embedder = createEmbedder(loadEmbeddingConfiguration(process.env), { fetch });
  const definitions = createEvaluationDefinitions({
    generateStructured: createGenerateStructured(provider),
    embedder,
    approvedPosts: await readApprovedPosts(approvedPostsFile),
    supportDocuments: await readSupportKnowledge(supportFile),
  });
  const fixtures = (await readEvaluationFixtures(fixturesDirectory)).filter(
    (fixture) => selected.length === 0 || selected.includes(fixture.evaluation),
  );

  const unknown = selected.filter((name) => !fixtures.some((item) => item.evaluation === name));
  if (unknown.length > 0) {
    throw new Error(`No fixture for: ${unknown.join(", ")}`);
  }

  let allPassed = true;
  for (const fixture of fixtures) {
    const definition = definitions.get(fixture.evaluation);
    if (definition === undefined) {
      throw new Error(`No evaluation is registered for ${fixture.evaluation}`);
    }
    console.info(`Running ${fixture.evaluation}: ${fixture.cases.length} cases...`);
    const report = await runEvaluation(definition, fixture, {
      clock: createSystemClock(),
      model: definition.model ?? provider.model,
    });
    console.info(`${formatEvaluationReport(report)}\n`);
    allPassed &&= report.score.passed;
  }
  process.exitCode = allPassed ? 0 : 1;
}

evaluate().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
