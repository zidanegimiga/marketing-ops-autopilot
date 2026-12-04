import type { EvaluationDefinition } from "../modules/evaluations/application/evaluation-definition.ts";
import { haldenServiceAreas } from "../modules/leads/adapters/static/halden-service-areas.ts";
import { createContactExtractionEvaluation } from "../modules/leads/application/contact-extraction-evaluation.ts";
import { createDraftReply } from "../modules/leads/application/draft-reply.ts";
import { createReadEnquiry } from "../modules/leads/application/read-enquiry.ts";
import { createReplyDraftingEvaluation } from "../modules/leads/application/reply-drafting-evaluation.ts";
import type { GenerateStructured } from "../modules/models/application/generate-structured.ts";
import { createReportSummaryEvaluation } from "../modules/reporting/application/report-summary-evaluation.ts";
import { createWriteSummary } from "../modules/reporting/application/write-summary.ts";

export interface EvaluationDependencies {
  readonly generateStructured: GenerateStructured;
}

// Every AI step with an evaluation. A fixture file names the evaluation it
// belongs to; the evaluation command matches them up by that name.
export function createEvaluationDefinitions({
  generateStructured,
}: EvaluationDependencies): ReadonlyMap<string, EvaluationDefinition> {
  const definitions: EvaluationDefinition[] = [
    createContactExtractionEvaluation(createReadEnquiry(generateStructured)),
    createReplyDraftingEvaluation(createDraftReply(generateStructured), haldenServiceAreas),
    createReportSummaryEvaluation(createWriteSummary(generateStructured)),
  ];
  return new Map(definitions.map((definition) => [definition.name, definition]));
}
