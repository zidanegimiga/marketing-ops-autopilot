import type { TeamMessage } from "../../team-chat/application/team-chat.ts";
import type { Lead } from "../domain/lead.ts";
import type { Assignment } from "../domain/lead-routing.ts";
import type { LeadScore } from "../domain/lead-scoring.ts";
import type { ReplyDraft } from "./draft-reply.ts";

export interface LeadAlertDetails {
  readonly lead: Lead;
  readonly score: LeadScore;
  readonly assignment: Assignment;
  readonly draft: ReplyDraft;
  readonly dealUrl: string | null;
}

export function describeService(lead: Lead): string {
  return lead.service.replaceAll("_", " ");
}

export function describePlace(lead: Lead): string {
  switch (lead.area?.status) {
    case "in-area":
    case "outside":
      return lead.area.name;
    case "unknown":
      return lead.area.text;
    default:
      return "an unknown area";
  }
}

// The deal name in the CRM: what, where and who, so the pipeline reads well.
export function dealTitle(lead: Lead): string {
  const who = lead.name ?? lead.phone ?? lead.email ?? "unknown sender";
  const service = describeService(lead);
  return `${service.charAt(0).toUpperCase()}${service.slice(1)}, ${describePlace(lead)}: ${who}`;
}

// What the assigned rep sees in the leads channel.
export function buildLeadAlert(details: LeadAlertDetails): TeamMessage {
  const { lead, score, assignment, draft, dealUrl } = details;
  const grade = `${score.grade.charAt(0).toUpperCase()}${score.grade.slice(1)}`;
  const headline = `${grade} lead: ${describeService(lead)} in ${describePlace(lead)}`;
  const draftLabel = draft.channel === "email" ? "Drafted email" : "Drafted text message";

  return {
    summary: `${headline}, for ${assignment.repName}`,
    headline,
    fields: [
      { label: "Name", value: lead.name ?? "Not given" },
      { label: "Phone", value: lead.phone ?? "Not given" },
      { label: "Email", value: lead.email ?? "Not given" },
      { label: "For", value: `${assignment.repName} (${assignment.reason})` },
      { label: "Score", value: `${score.points} (${score.grade})` },
      { label: "Source", value: lead.source.replaceAll("_", " ") },
    ],
    sections: [
      { title: "Their message", text: lead.message, quoted: true },
      { title: "Why this grade", text: score.reasons.map((reason) => `- ${reason}`).join("\n") },
      ...(lead.flags.length === 0
        ? []
        : [
            {
              title: "Check",
              text: lead.flags.map((flag) => `- ${flag.replaceAll("_", " ")}`).join("\n"),
            },
          ]),
      {
        title: draftLabel,
        text: draft.subject === null ? draft.body : `Subject: ${draft.subject}\n\n${draft.body}`,
        quoted: true,
      },
    ],
    links: dealUrl === null ? [] : [{ label: "Open the deal in HubSpot", url: dealUrl }],
  };
}
