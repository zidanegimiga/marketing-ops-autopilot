import { z } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import type { EmailSender } from "../../email/application/email-sender.ts";
import type { WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import { permanentFailure } from "../../runs/domain/step-failure.ts";
import type { TeamChat, TeamMessage } from "../../team-chat/application/team-chat.ts";
import type { AlertMessage, ReplyChannel } from "../domain/lead-reply.ts";
import type { LeadReplyRepository } from "./lead-reply-repository.ts";
import { sendLeadReplyWorkflow } from "./reply-actions.ts";

// Started by a button press or the edit form. Subject and body are present
// only when the rep edited the draft.
export const sendLeadReplyInputSchema = z.object({
  replyId: z.string().min(1).max(100),
  sentBy: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(200).optional(),
  body: z.string().trim().min(1).max(5000).optional(),
});

export type SendLeadReplyInput = z.infer<typeof sendLeadReplyInputSchema>;

export interface SendLeadReplyDependencies {
  readonly repository: LeadReplyRepository;
  readonly emailSender: EmailSender;
  readonly teamChat: TeamChat;
  readonly clock: Clock;
}

// What the run needs from the stored reply, kept as the first step's output
// so a resent run works from the same text.
interface ReplyToSend {
  readonly channel: ReplyChannel;
  readonly repName: string;
  readonly recipientName: string | null;
  readonly recipientEmail: string | null;
  readonly subject: string | null;
  readonly body: string;
  readonly edited: boolean;
  readonly alert: AlertMessage | null;
}

export function createSendLeadReplyWorkflow(
  dependencies: SendLeadReplyDependencies,
): WorkflowDefinition<SendLeadReplyInput> {
  const { repository, emailSender, teamChat, clock } = dependencies;
  return {
    name: sendLeadReplyWorkflow,
    // Copying the draft into an email or a phone and recording it.
    minutesSavedPerRun: 3,
    parseInput: (input) => sendLeadReplyInputSchema.parse(input),
    async execute(input, steps) {
      const reply = await steps.run("check-reply", async (): Promise<ReplyToSend | null> => {
        const stored = await repository.find(input.replyId);
        if (stored === undefined) {
          throw permanentFailure(`No lead reply with id ${input.replyId}`);
        }
        if (stored.status === "sent") {
          return null;
        }
        const subject = stored.channel === "email" ? (input.subject ?? stored.subject) : null;
        const body = input.body ?? stored.body;
        return {
          channel: stored.channel,
          repName: stored.repName,
          recipientName: stored.recipient.name,
          recipientEmail: stored.recipient.email,
          subject,
          body,
          edited: subject !== stored.subject || body !== stored.body,
          alert: stored.alert,
        };
      });
      if (reply === null) {
        return;
      }

      if (reply.channel === "email") {
        await steps.run("send-email", (idempotencyKey) => {
          if (reply.recipientEmail === null) {
            throw permanentFailure("The reply is an email but the lead gave no address");
          }
          return emailSender.send({
            to: { email: reply.recipientEmail, name: reply.recipientName },
            fromName: reply.repName,
            subject: reply.subject ?? "Your enquiry to Halden Roofing & Exteriors",
            text: reply.body,
            idempotencyKey,
          });
        });
      }

      await steps.run("mark-sent", () =>
        repository.markSent(input.replyId, {
          subject: reply.subject,
          body: reply.body,
          sentBy: input.sentBy,
          sentAt: clock.now(),
        }),
      );

      const { alert } = reply;
      if (alert !== null) {
        await steps.run("update-alert", () =>
          teamChat.update(
            { channel: alert.channel, messageId: alert.messageId },
            alertAfterSending(alert.content, reply, input.sentBy),
          ),
        );
      }
    },
  };
}

// The alert as it was, with the buttons replaced by who sent the reply, and
// the text that went out when it was edited.
export function alertAfterSending(
  alert: TeamMessage,
  reply: Pick<ReplyToSend, "channel" | "subject" | "body" | "edited">,
  sentBy: string,
): TeamMessage {
  const how = reply.channel === "email" ? `Emailed by ${sentBy}` : `Sent from a phone by ${sentBy}`;
  return {
    ...alert,
    actions: [],
    sections: [
      ...alert.sections,
      reply.edited
        ? {
            title: `${how}, after editing`,
            text:
              reply.subject === null ? reply.body : `Subject: ${reply.subject}\n\n${reply.body}`,
            quoted: true,
          }
        : { text: `${how}.` },
    ],
  };
}
