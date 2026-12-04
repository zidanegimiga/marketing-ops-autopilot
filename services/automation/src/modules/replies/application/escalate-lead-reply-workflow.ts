import { z } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import type { WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import type { TeamChat, TeamMember, TeamMessage } from "../../team-chat/application/team-chat.ts";
import type { AlertMessage } from "../domain/lead-reply.ts";
import type { LeadReplyRepository } from "./lead-reply-repository.ts";
import { escalateLeadReplyWorkflow } from "./reply-actions.ts";

export const escalateLeadReplyInputSchema = z.object({
  replyId: z.string().min(1).max(100),
});

export type EscalateLeadReplyInput = z.infer<typeof escalateLeadReplyInputSchema>;

export interface EscalateLeadReplyDependencies {
  readonly repository: LeadReplyRepository;
  readonly teamChat: TeamChat;
  readonly clock: Clock;
  // Told about every lead still waiting, with the rep.
  readonly salesLead: TeamMember;
}

interface ReplyToEscalate {
  readonly rep: TeamMember;
  readonly recipient: string;
  readonly createdAt: string;
  readonly alert: AlertMessage;
}

export function createEscalateLeadReplyWorkflow(
  dependencies: EscalateLeadReplyDependencies,
): WorkflowDefinition<EscalateLeadReplyInput> {
  const { repository, teamChat, clock, salesLead } = dependencies;
  return {
    name: escalateLeadReplyWorkflow,
    // Checking the leads channel for leads nobody has answered.
    minutesSavedPerRun: 5,
    parseInput: (input) => escalateLeadReplyInputSchema.parse(input),
    async execute({ replyId }, steps) {
      const reply = await steps.run("check-reply", async (): Promise<ReplyToEscalate | null> => {
        const stored = await repository.find(replyId);
        // Sent in the meantime, already escalated, or never posted: nothing to say.
        if (
          stored === undefined ||
          stored.status === "sent" ||
          stored.escalatedAt !== null ||
          stored.alert === null
        ) {
          return null;
        }
        return {
          rep: { id: stored.repId, name: stored.repName },
          recipient:
            stored.recipient.name ??
            stored.recipient.phone ??
            stored.recipient.email ??
            "a new lead",
          createdAt: stored.createdAt.toISOString(),
          alert: stored.alert,
        };
      });
      if (reply === null) {
        return;
      }

      await steps.run("post-in-thread", () =>
        teamChat.reply(
          { channel: reply.alert.channel, messageId: reply.alert.messageId },
          escalationMessage(reply, salesLead, clock.now()),
        ),
      );
      await steps.run("mark-escalated", () => repository.markEscalated(replyId, clock.now()));
    },
  };
}

export function escalationMessage(
  reply: Pick<ReplyToEscalate, "rep" | "recipient" | "createdAt">,
  salesLead: TeamMember,
  now: Date,
): TeamMessage {
  const waited = describeWait(now.getTime() - new Date(reply.createdAt).getTime());
  const headline = `${reply.recipient} has been waiting ${waited} for a reply`;
  const mentions = reply.rep.id === salesLead.id ? [reply.rep] : [reply.rep, salesLead];
  return {
    summary: headline,
    headline,
    mentions,
    fields: [],
    sections: [{ text: "Send the reply above, or mark it as sent if you answered another way." }],
    links: [],
  };
}

function describeWait(milliseconds: number): string {
  const minutes = Math.max(1, Math.round(milliseconds / 60_000));
  if (minutes < 90) {
    return minutes === 1 ? "1 minute" : `${minutes} minutes`;
  }
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}
