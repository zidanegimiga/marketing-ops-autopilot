import type { EvaluationDefinition } from "../../evaluations/application/evaluation-definition.ts";
import type { KnowledgeBase } from "../../knowledge/application/knowledge-base.ts";
import type { KnowledgeDocument } from "../../knowledge/domain/knowledge-document.ts";
import { type FeedbackItem, feedbackItemSchema } from "../domain/feedback.ts";
import type { ClassifyFeedback } from "./classify-feedback.ts";
import type { DraftSupportReply } from "./draft-support-reply.ts";
import { createFindSupportSources } from "./find-support-sources.ts";

// Measures classification on invented reviews and emails in
// fixtures/evaluations/feedback-triage.json.
export function createFeedbackTriageEvaluation(
  classify: ClassifyFeedback,
): EvaluationDefinition<FeedbackItem> {
  return {
    name: "feedback-triage",
    inputSchema: feedbackItemSchema,
    async run(item) {
      const { classification, attempts } = await classify(item);
      return { output: classification, attempts };
    },
  };
}

export interface SupportReplyEvaluationDependencies {
  readonly knowledge: KnowledgeBase;
  readonly supportDocuments: readonly KnowledgeDocument[];
  readonly classify: ClassifyFeedback;
  readonly draftReply: DraftSupportReply;
}

// Measures the reply drafting on the cases in
// fixtures/evaluations/support-reply.json, with sources found as in the
// workflow. The support documents are indexed once, before the first case.
export function createSupportReplyEvaluation({
  knowledge,
  supportDocuments,
  classify,
  draftReply,
}: SupportReplyEvaluationDependencies): EvaluationDefinition<FeedbackItem> {
  const findSources = createFindSupportSources(knowledge);
  let indexed: Promise<unknown> | undefined;
  return {
    name: "support-reply",
    inputSchema: feedbackItemSchema,
    async run(item) {
      indexed ??= knowledge.add(supportDocuments);
      await indexed;
      const { classification } = await classify(item);
      const sources = await findSources(item);
      const draft = await draftReply({ item, classification, sources });
      // "withheld" holds the problems that kept the reply back, "cited" the
      // ids of the sources it relies on, such as "workmanship-warranty".
      return {
        output:
          draft.status === "drafted"
            ? {
                withheld: "",
                cited: draft.cited.map(({ id }) => id).join(" "),
                body: draft.body,
              }
            : { withheld: draft.problems.join("; "), cited: "", body: "" },
        attempts: draft.attempts,
      };
    },
  };
}
