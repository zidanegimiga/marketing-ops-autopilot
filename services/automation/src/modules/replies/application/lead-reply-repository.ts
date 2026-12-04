import type { AlertMessage, LeadReply, NewLeadReply } from "../domain/lead-reply.ts";

export interface SentReply {
  readonly subject: string | null;
  readonly body: string;
  readonly sentBy: string;
  readonly sentAt: Date;
}

export class ReplyNotFoundError extends Error {
  constructor(replyId: string) {
    super(`No lead reply with id ${replyId}`);
    this.name = "ReplyNotFoundError";
  }
}

export interface LeadReplyRepository {
  // Saves a new reply, or returns the one already saved with the same id, so
  // a retried step does not fail on its own earlier write.
  save(reply: NewLeadReply): Promise<LeadReply>;
  find(replyId: string): Promise<LeadReply | undefined>;
  recordAlert(replyId: string, alert: AlertMessage): Promise<void>;
  // Records what was sent, unless the reply was already sent.
  markSent(replyId: string, sent: SentReply): Promise<"marked" | "already_sent">;
  markEscalated(replyId: string, escalatedAt: Date): Promise<void>;
  // Replies still awaiting the rep, not yet escalated, whose alert was posted
  // and whose due time has passed. Oldest first.
  listDueForEscalation(now: Date, limit: number): Promise<LeadReply[]>;
}
