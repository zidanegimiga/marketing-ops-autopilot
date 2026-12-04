import type { EvaluationDefinition } from "../modules/evaluations/application/evaluation-definition.ts";
import { createInMemoryKnowledgeRepository } from "../modules/knowledge/adapters/in-memory/in-memory-knowledge-repository.ts";
import { createKnowledgeBase } from "../modules/knowledge/application/knowledge-base.ts";
import { createKnowledgeRetrievalEvaluation } from "../modules/knowledge/application/knowledge-retrieval-evaluation.ts";
import type { KnowledgeDocument } from "../modules/knowledge/domain/knowledge-document.ts";
import { haldenServiceAreas } from "../modules/leads/adapters/static/halden-service-areas.ts";
import { createContactExtractionEvaluation } from "../modules/leads/application/contact-extraction-evaluation.ts";
import { createDraftReply } from "../modules/leads/application/draft-reply.ts";
import { createReadEnquiry } from "../modules/leads/application/read-enquiry.ts";
import { createReplyDraftingEvaluation } from "../modules/leads/application/reply-drafting-evaluation.ts";
import type { Embedder } from "../modules/models/application/embedder.ts";
import type { GenerateStructured } from "../modules/models/application/generate-structured.ts";
import { createReportSummaryEvaluation } from "../modules/reporting/application/report-summary-evaluation.ts";
import { createWriteSummary } from "../modules/reporting/application/write-summary.ts";
import { createSystemClock } from "../shared/clock.ts";

export interface EvaluationDependencies {
  readonly generateStructured: GenerateStructured;
  readonly embedder: Embedder;
  // Indexed into a knowledge base in memory, so retrieval needs no database.
  readonly approvedPosts: readonly KnowledgeDocument[];
}

// Every AI step with an evaluation. A fixture file names the evaluation it
// belongs to; the evaluation command matches them up by that name.
export function createEvaluationDefinitions({
  generateStructured,
  embedder,
  approvedPosts,
}: EvaluationDependencies): ReadonlyMap<string, EvaluationDefinition> {
  const definitions: EvaluationDefinition[] = [
    createContactExtractionEvaluation(createReadEnquiry(generateStructured)),
    createReplyDraftingEvaluation(createDraftReply(generateStructured), haldenServiceAreas),
    createReportSummaryEvaluation(createWriteSummary(generateStructured)),
    createKnowledgeRetrievalEvaluation(
      createKnowledgeBase({
        repository: createInMemoryKnowledgeRepository(),
        embedder,
        clock: createSystemClock(),
      }),
      approvedPosts,
      embedder.model,
    ),
  ];
  return new Map(definitions.map((definition) => [definition.name, definition]));
}
