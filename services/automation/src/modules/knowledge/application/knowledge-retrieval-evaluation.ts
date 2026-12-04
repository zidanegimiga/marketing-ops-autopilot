import { z } from "zod";
import type { EvaluationDefinition } from "../../evaluations/application/evaluation-definition.ts";
import type { KnowledgeDocument } from "../domain/knowledge-document.ts";
import type { KnowledgeBase } from "./knowledge-base.ts";

// Measures search on the past approved posts with questions in
// fixtures/evaluations/knowledge-retrieval.json. The posts are indexed into
// the given knowledge base once, before the first case.
export function createKnowledgeRetrievalEvaluation(
  knowledge: KnowledgeBase,
  documents: readonly KnowledgeDocument[],
  embeddingModel: string,
): EvaluationDefinition<string> {
  let indexed: Promise<unknown> | undefined;
  return {
    name: "knowledge-retrieval",
    model: embeddingModel,
    inputSchema: z.string().min(1),
    async run(query) {
      indexed ??= knowledge.add(documents);
      await indexed;
      const matches = await knowledge.search(query, { kinds: ["approved_post"], limit: 3 });
      return {
        // "top" lists the three closest posts, so a check can ask for one
        // anywhere in them; "first" is the closest alone.
        output: {
          top: matches.map((match) => match.document.id).join(" "),
          first: matches[0]?.document.id ?? null,
        },
        attempts: 1,
      };
    },
  };
}
