import { z } from "zod";
import type { GenerateStructured } from "../../models/application/generate-structured.ts";
import type { Lead } from "../domain/lead.ts";

export const replyChannels = ["email", "text_message"] as const;

export type ReplyChannel = (typeof replyChannels)[number];

const draftSchema = z.object({
  subject: z.string().nullable(),
  body: z.string().min(1),
});

export interface ReplyDraft {
  readonly channel: ReplyChannel;
  readonly subject: string | null;
  readonly body: string;
  readonly model: string;
  readonly attempts: number;
}

export interface ReplyRequest {
  readonly lead: Lead;
  readonly repName: string;
}

export type DraftReply = (request: ReplyRequest) => Promise<ReplyDraft>;

const instructions = `You write the first reply to a new enquiry for Halden Roofing & Exteriors, a roofing and gutter company in Nairobi, Kenya.
Write as the named sales rep, in plain, warm Kenyan business English.
- Greet the sender by first name when you know it; otherwise use "Hello".
- Show you read the enquiry: name the problem and the place in a few words.
- If the job is urgent, say the rep will call today. Otherwise offer a site visit and ask when suits them.
- Never quote a price, a cost or a date. Never invent facts that are not in the enquiry.
- No placeholders in square brackets. Do not sign off: the signature is added after your text.
For an email: a short subject line and a body under 120 words.
For a text message: subject is null and the body is under 300 characters.`;

// Writes the reply the rep sends after checking it. Email when there is an
// address, otherwise a text message for SMS or WhatsApp.
export function createDraftReply(generateStructured: GenerateStructured): DraftReply {
  return async ({ lead, repName }) => {
    const channel: ReplyChannel = lead.email === null ? "text_message" : "email";
    const { value, model, attempts } = await generateStructured({
      system: instructions,
      prompt: describeEnquiry(lead, repName, channel),
      schema: draftSchema,
      temperature: 0.3,
    });
    return {
      channel,
      subject: channel === "email" ? value.subject : null,
      body: `${value.body.trim()}\n\n${signature(repName, channel)}`,
      model,
      attempts,
    };
  };
}

// Added in code rather than asked of the model: it never varies, and small
// models often leave it out.
function signature(repName: string, channel: ReplyChannel): string {
  return channel === "email"
    ? `${repName}\nHalden Roofing & Exteriors`
    : `${repName}, Halden Roofing`;
}

function describePlace(lead: Lead): string {
  switch (lead.area?.status) {
    case "in-area":
      return `${lead.area.name} (in our service area)`;
    case "outside":
      return `${lead.area.name} (outside our service area: do not say we cover it; say the team will check whether a crew can travel there)`;
    case "unknown":
      return `${lead.area.text} (not sure it is in our service area: ask where the property is)`;
    default:
      return "not given (ask where the property is)";
  }
}

function describeEnquiry(lead: Lead, repName: string, channel: ReplyChannel): string {
  return [
    `Write a ${channel === "email" ? "email" : "text message"} from ${repName}.`,
    `Sender's name: ${lead.name ?? "not given"}`,
    `Place: ${describePlace(lead)}`,
    `Service: ${lead.service.replaceAll("_", " ")}`,
    `Property: ${lead.propertyType}`,
    `Urgent: ${lead.urgent ? "yes" : "no"}`,
    "Their message:",
    lead.message,
  ].join("\n");
}
