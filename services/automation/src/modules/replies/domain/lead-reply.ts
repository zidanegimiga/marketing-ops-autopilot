import type { TeamMessage } from "../../team-chat/application/team-chat.ts";

export type ReplyChannel = "email" | "text_message";

export type ReplyStatus = "awaiting" | "sent";

export interface ReplyRecipient {
  readonly name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
}

// Where the lead alert was posted and what it said, so it can be updated and
// replied to in its thread.
export interface AlertMessage {
  readonly channel: string;
  readonly messageId: string;
  readonly content: TeamMessage;
}

// The drafted first reply to a lead and what happened to it. Its id is the
// lead follow-up run's id: one reply per lead.
export interface LeadReply {
  readonly id: string;
  readonly repId: string;
  readonly repName: string;
  readonly channel: ReplyChannel;
  readonly recipient: ReplyRecipient;
  readonly subject: string | null;
  readonly body: string;
  readonly status: ReplyStatus;
  readonly alert: AlertMessage | null;
  readonly createdAt: Date;
  readonly escalationDueAt: Date;
  readonly escalatedAt: Date | null;
  readonly sentAt: Date | null;
  readonly sentBy: string | null;
}

export type NewLeadReply = Omit<
  LeadReply,
  "status" | "alert" | "escalatedAt" | "sentAt" | "sentBy"
>;

export function escalationDueAt(createdAt: Date, minutes: number): Date {
  return new Date(createdAt.getTime() + minutes * 60_000);
}
