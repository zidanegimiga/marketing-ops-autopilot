import { z } from "zod";
import type { Crm } from "../../crm/application/crm.ts";
import { replyActions } from "../../replies/application/reply-actions.ts";
import type { ReplyTracking } from "../../replies/application/track-replies.ts";
import type { StepRunner, WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import type { TeamChat } from "../../team-chat/application/team-chat.ts";
import type { EnrichmentOutcome } from "../domain/enrich-lead.ts";
import { type Lead, leadSources } from "../domain/lead.ts";
import type { RoutingStrategy, SalesTeam } from "../domain/lead-routing.ts";
import type { ScoringStrategy } from "../domain/lead-scoring.ts";
import type { DraftReply } from "./draft-reply.ts";
import { buildLeadAlert, dealTitle, describePlace } from "./lead-alert.ts";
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
  readonly draftReply: DraftReply;
  readonly crm: Crm;
  readonly teamChat: TeamChat;
  readonly replies: ReplyTracking;
}

export function createLeadFollowUpWorkflow(
  dependencies: LeadFollowUpDependencies,
): WorkflowDefinition<LeadSubmission> {
  return {
    name: "lead-follow-up",
    // Reading the enquiry, choosing a rep, entering the lead in the CRM and
    // writing the first reply by hand.
    minutesSavedPerRun: 25,
    parseInput: (input) => leadSubmissionSchema.parse(input),
    execute: (submission, steps) => followUp(submission, steps, dependencies),
  };
}

async function followUp(
  submission: LeadSubmission,
  steps: StepRunner,
  {
    readEnquiry,
    enrichLead,
    scoring,
    routing,
    team,
    draftReply,
    crm,
    teamChat,
    replies,
  }: LeadFollowUpDependencies,
): Promise<void> {
  const enquiry = await steps.run("read-enquiry", async () => {
    const { value, model, attempts } = await readEnquiry(submission.message);
    return { ...value, model, attempts };
  });

  const enrichment = await steps.run("enrich", async () => enrichLead(toLead(submission, enquiry)));
  if (enrichment.status === "rejected") {
    return;
  }

  const { lead } = enrichment;
  const score = await steps.run("score", async () => scoring.score(lead));
  const assignment = await steps.run("route", async () => routing.route(lead, team));
  const draft = await steps.run("draft-reply", () =>
    draftReply({ lead, repName: assignment.repName }),
  );
  // One reply per lead, keyed by this run, so the buttons and the escalation
  // can find it.
  const reply = {
    id: steps.runId,
    channel: draft.channel,
    recipient: { name: lead.name, email: lead.email, phone: lead.phone },
    subject: draft.subject,
    body: draft.body,
  };
  await steps.run("record-reply", () =>
    replies.record({ ...reply, repId: assignment.repId, repName: assignment.repName }),
  );

  const contact = await steps.run("create-contact", () =>
    crm.findOrCreateContact({
      name: lead.name,
      email: lead.email,
      phone: lead.phone,
      area: lead.area === null ? lead.areaText : describePlace(lead),
    }),
  );
  const deal = await steps.run("create-deal", (idempotencyKey) =>
    crm.createDeal({
      contactId: contact.contactId,
      title: dealTitle(lead),
      grade: score.grade,
      score: score.points,
      service: lead.service,
      assignedRep: assignment.repName,
      idempotencyKey,
    }),
  );

  const alert = {
    ...buildLeadAlert({ lead, score, assignment, draft, dealUrl: deal.url }),
    actions: replyActions(reply),
  };
  const posted = await steps.run("notify-rep", () => teamChat.post("leads", alert));
  await steps.run("remember-alert", () =>
    replies.rememberAlert(reply.id, { ...posted, content: alert }),
  );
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
