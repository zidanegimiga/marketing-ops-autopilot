import { z } from "zod";
import type { EvaluationDefinition } from "../../evaluations/application/evaluation-definition.ts";
import type { Lead } from "../domain/lead.ts";
import { propertyTypes, serviceTypes } from "../domain/lead-vocabulary.ts";
import { resolveArea, type ServiceAreaDirectory } from "../domain/service-area.ts";
import type { DraftReply } from "./draft-reply.ts";

const caseSchema = z.object({
  repName: z.string().min(1),
  name: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  area: z.string().nullable(),
  service: z.enum(serviceTypes),
  propertyType: z.enum(propertyTypes),
  urgent: z.boolean(),
  message: z.string().min(1),
});

type ReplyCase = z.infer<typeof caseSchema>;

// Measures draftReply on invented leads in fixtures/evaluations/reply-drafting.json.
// Areas are resolved as in the workflow, so the model sees the same place
// description it gets in a real run.
export function createReplyDraftingEvaluation(
  draftReply: DraftReply,
  serviceAreas: ServiceAreaDirectory,
): EvaluationDefinition<ReplyCase> {
  return {
    name: "reply-drafting",
    inputSchema: caseSchema,
    async run({ repName, ...fields }) {
      const draft = await draftReply({ lead: toLead(fields, serviceAreas), repName });
      return { output: draft, attempts: draft.attempts };
    },
  };
}

function toLead(fields: Omit<ReplyCase, "repName">, serviceAreas: ServiceAreaDirectory): Lead {
  return {
    source: "website_form",
    message: fields.message,
    name: fields.name,
    email: fields.email,
    phone: fields.phone,
    areaText: fields.area,
    area: fields.area === null ? null : resolveArea(fields.area, serviceAreas),
    service: fields.service,
    propertyType: fields.propertyType,
    urgent: fields.urgent,
    flags: [],
  };
}
