import { z } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import type { EmailSender } from "../../email/application/email-sender.ts";
import type { WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import { permanentFailure } from "../../runs/domain/step-failure.ts";
import type { TeamChat, TeamMessage } from "../../team-chat/application/team-chat.ts";
import {
  type FeedbackAlert,
  type FeedbackResponse,
  minutesToFirstResponse,
} from "../domain/feedback-record.ts";
import { replySubject, respondToFeedbackWorkflow } from "./feedback-actions.ts";
import type { FeedbackRepository } from "./feedback-repository.ts";

// Started by Send, by the reply form, or by Mark as replied. Subject and body
// are present only when someone edited or wrote the reply.
export const respondToFeedbackInputSchema = z.object({
  feedbackId: z.string().min(1).max(100),
  action: z.enum(["send_email", "mark_replied"]),
  respondedBy: z.string().trim().min(1).max(200),
  subject: z.string().trim().min(1).max(300).optional(),
  body: z.string().trim().min(1).max(10_000).optional(),
});

export type RespondToFeedbackInput = z.infer<typeof respondToFeedbackInputSchema>;

export interface RespondToFeedbackDependencies {
  readonly feedback: FeedbackRepository;
  readonly emailSender: EmailSender;
  readonly teamChat: TeamChat;
  readonly clock: Clock;
}

// The sender's name on replies to customers.
const fromName = "Halden Roofing & Exteriors";

// What the run needs from the stored item, kept as the first step's output so
// a resent run works from the same text.
interface ResponseToGive {
  readonly email: {
    readonly address: string;
    readonly name: string | null;
    readonly subject: string;
    readonly body: string;
  } | null;
  readonly subject: string | null;
  readonly body: string | null;
  readonly edited: boolean;
  readonly receivedAt: string;
  readonly alert: FeedbackAlert | null;
}

export function createRespondToFeedbackWorkflow(
  dependencies: RespondToFeedbackDependencies,
): WorkflowDefinition<RespondToFeedbackInput> {
  const { feedback, emailSender, teamChat, clock } = dependencies;
  return {
    name: respondToFeedbackWorkflow,
    // Copying the reply into an email and recording that the customer was
    // answered.
    minutesSavedPerRun: 3,
    parseInput: (input) => respondToFeedbackInputSchema.parse(input),
    async execute(input, steps) {
      const toGive = await steps.run("check-feedback", async (): Promise<ResponseToGive | null> => {
        const record = await feedback.find(input.feedbackId);
        if (record === undefined) {
          throw permanentFailure(`No feedback item with id ${input.feedbackId}`);
        }
        if (record.response !== null) {
          return null;
        }
        const base = { receivedAt: record.item.receivedAt, alert: record.alert };
        if (input.action === "mark_replied") {
          return { ...base, email: null, subject: null, body: null, edited: false };
        }
        const address = record.item.customer.email;
        if (address === undefined) {
          throw permanentFailure("The customer gave no email address; reply another way");
        }
        const drafted = record.reply.status === "drafted" ? record.reply.body : null;
        const body = input.body ?? drafted;
        if (body === null) {
          throw permanentFailure("There is no drafted reply to send; write one with Write reply");
        }
        const subject = input.subject ?? replySubject(record.item);
        return {
          ...base,
          email: { address, name: record.item.customer.name ?? null, subject, body },
          subject,
          body,
          edited: body !== drafted,
        };
      });
      if (toGive === null) {
        return;
      }

      const { email } = toGive;
      if (email !== null) {
        await steps.run("send-email", (idempotencyKey) =>
          emailSender.send({
            to: { email: email.address, name: email.name },
            fromName,
            subject: email.subject,
            text: email.body,
            idempotencyKey,
          }),
        );
      }

      const response = await steps.run("record-response", async () => {
        const recorded: FeedbackResponse = {
          kind: email === null ? "marked_replied" : "emailed",
          respondedBy: input.respondedBy,
          respondedAt: clock.now(),
          subject: toGive.subject,
          body: toGive.body,
        };
        const outcome = await feedback.recordResponse(input.feedbackId, recorded);
        return outcome === "recorded" ? recorded : null;
      });
      if (response === null) {
        return;
      }

      const { alert } = toGive;
      if (alert !== null) {
        // The step's output comes back from the run log as JSON.
        const minutes =
          minutesToFirstResponse(toGive.receivedAt, {
            respondedAt: new Date(response.respondedAt),
          }) ?? 0;
        await steps.run("update-alert", () =>
          teamChat.update(
            { channel: alert.channel, messageId: alert.messageId },
            alertAfterResponse(alert.content, {
              kind: response.kind,
              respondedBy: input.respondedBy,
              minutes,
              edited: toGive.edited,
              subject: toGive.subject,
              body: toGive.body,
            }),
          ),
        );
      }
    },
  };
}

export interface ResponseOutcome {
  readonly kind: FeedbackResponse["kind"];
  readonly respondedBy: string;
  readonly minutes: number;
  readonly edited: boolean;
  readonly subject: string | null;
  readonly body: string | null;
}

// The alert as it was, with the buttons replaced by who answered and how long
// the customer waited, and the text that went out when it was edited.
export function alertAfterResponse(alert: TeamMessage, response: ResponseOutcome): TeamMessage {
  const how = response.kind === "emailed" ? "Emailed" : "Marked as replied";
  const line = `${how} by ${response.respondedBy}, ${describeWait(response.minutes)} after it arrived`;
  return {
    ...alert,
    actions: [],
    sections: [
      ...alert.sections,
      response.edited && response.body !== null
        ? {
            title: line,
            text:
              response.subject === null
                ? response.body
                : `Subject: ${response.subject}\n\n${response.body}`,
            quoted: true,
          }
        : { text: `${line}.` },
    ],
  };
}

// Such as "45 minutes", "2 hours 16 minutes" or "1 day 3 hours".
export function describeWait(minutes: number): string {
  const unit = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"}`;
  if (minutes < 60) {
    return unit(minutes, "minute");
  }
  if (minutes < 24 * 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0 ? unit(hours, "hour") : `${unit(hours, "hour")} ${unit(rest, "minute")}`;
  }
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor((minutes % (24 * 60)) / 60);
  return hours === 0 ? unit(days, "day") : `${unit(days, "day")} ${unit(hours, "hour")}`;
}
