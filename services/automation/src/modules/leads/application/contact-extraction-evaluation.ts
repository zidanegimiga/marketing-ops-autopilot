import { z } from "zod";
import type { EvaluationDefinition } from "../../evaluations/application/evaluation-definition.ts";
import type { ReadEnquiry } from "./read-enquiry.ts";

// Measures readEnquiry on invented enquiries in
// fixtures/evaluations/contact-extraction.json.
export function createContactExtractionEvaluation(
  readEnquiry: ReadEnquiry,
): EvaluationDefinition<string> {
  return {
    name: "contact-extraction",
    inputSchema: z.string().min(1),
    async run(message) {
      const result = await readEnquiry(message);
      return { output: result.value, attempts: result.attempts };
    },
  };
}
