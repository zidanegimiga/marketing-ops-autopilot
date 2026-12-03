import { z } from "zod";
import type { StepRunner, WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import type { EnrichmentOutcome } from "../domain/enrich-lead.ts";
import { type Lead, leadSources } from "../domain/lead.ts";
import type { RoutingStrategy, SalesTeam } from "../domain/lead-routing.ts";
import type { ScoringStrategy } from "../domain/lead-scoring.ts";
import type { Enquiry, ReadEnquiry } from "./read-enquiry.ts";

const formField = z.string().trim().min(1).max(200).optional();

// What the website form (through n8n) sends. Only the message is required;
// the other fields are whatever the form collected.
export const leadSubmissionSchema = z.object({
  source: z.enum(leadSources),
  message: z.string().trim().min(1).max(5000),
  name: formField,
  email: formField,
  phone: formField,
  area: formField,
});

export type LeadSubmission = z.infer<typeof leadSubmissionSchema>;

export interface LeadFollowUpDependencies {
  readonly readEnquiry: ReadEnquiry;
  readonly enrichLead: (lead: Lead) => EnrichmentOutcome;
  readonly scoring: ScoringStrategy;
  readonly routing: RoutingStrategy;
  readonly team: SalesTeam;
}

export function createLeadFollowUpWorkflow(
  dependencies: LeadFollowUpDependencies,
): WorkflowDefinition<LeadSubmission> {
  return {
    name: "lead-follow-up",
    // Reading the enquiry, looking up the area and choosing a rep by hand.
    minutesSavedPerRun: 15,
    parseInput: (input) => leadSubmissionSchema.parse(input),
    execute: (submission, steps) => followUp(submission, steps, dependencies),
  };
}

async function followUp(
  submission: LeadSubmission,
  steps: StepRunner,
  { readEnquiry, enrichLead, scoring, routing, team }: LeadFollowUpDependencies,
): Promise<void> {
  const enquiry = await steps.run("read-enquiry", async () => {
    const { value, model, attempts } = await readEnquiry(submission.message);
    return { ...value, model, attempts };
  });

  const enrichment = await steps.run("enrich", async () => enrichLead(toLead(submission, enquiry)));
  if (enrichment.status === "rejected") {
    return;
  }

  await steps.run("score", async () => scoring.score(enrichment.lead));
  await steps.run("route", async () => routing.route(enrichment.lead, team));
}

// Fields typed into the form win over what the model read from the message.
export function toLead(submission: LeadSubmission, enquiry: Enquiry): Lead {
  return {
    source: submission.source,
    message: submission.message,
    name: submission.name ?? enquiry.name,
    email: submission.email ?? enquiry.email,
    phone: submission.phone ?? enquiry.phone,
    areaText: submission.area ?? enquiry.area,
    area: null,
    service: enquiry.service,
    propertyType: enquiry.propertyType,
    urgent: enquiry.urgent,
    flags: [],
  };
}
