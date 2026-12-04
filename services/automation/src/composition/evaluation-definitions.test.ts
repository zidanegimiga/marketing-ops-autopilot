import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readEvaluationFixtures } from "../modules/evaluations/adapters/files/read-evaluation-fixtures.ts";
import { createHashingEmbedder } from "../modules/models/adapters/hashing/hashing-embedder.ts";
import { createGenerateStructured } from "../modules/models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../modules/models/testing/scripted-model-provider.ts";
import { createEvaluationDefinitions } from "./evaluation-definitions.ts";

const fixturesDirectory = fileURLToPath(
  new URL("../../../../fixtures/evaluations", import.meta.url),
);

const definitions = createEvaluationDefinitions({
  generateStructured: createGenerateStructured(createScriptedModelProvider([])),
  embedder: createHashingEmbedder(),
  approvedPosts: [],
  supportDocuments: [],
});

describe("evaluation definitions", () => {
  it("registers every evaluation", () => {
    expect([...definitions.keys()]).toEqual([
      "contact-extraction",
      "reply-drafting",
      "report-summary",
      "knowledge-retrieval",
      "content-drafting",
      "feedback-triage",
      "support-reply",
    ]);
  });

  it("has a definition for every fixture file, and every case input fits it", async () => {
    const fixtures = await readEvaluationFixtures(fixturesDirectory);

    expect(fixtures.length).toBeGreaterThan(0);
    for (const fixture of fixtures) {
      const definition = definitions.get(fixture.evaluation);
      expect(definition, fixture.evaluation).toBeDefined();
      for (const testCase of fixture.cases) {
        expect(definition?.inputSchema.safeParse(testCase.input).success, testCase.id).toBe(true);
      }
    }
  });
});
