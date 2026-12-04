import type { Clock } from "../../../shared/clock.ts";
import { type AlertMessage, escalationDueAt, type NewLeadReply } from "../domain/lead-reply.ts";
import type { LeadReplyRepository } from "./lead-reply-repository.ts";

export type ReplyToRecord = Omit<NewLeadReply, "createdAt" | "escalationDueAt">;

// What the lead workflow needs from this module: save the draft with its
// escalation time, and remember where the alert went.
export interface ReplyTracking {
  record(reply: ReplyToRecord): Promise<void>;
  rememberAlert(replyId: string, alert: AlertMessage): Promise<void>;
}

export interface ReplyTrackingDependencies {
  readonly repository: LeadReplyRepository;
  readonly clock: Clock;
  readonly escalationMinutes: number;
}

export function createReplyTracking({
  repository,
  clock,
  escalationMinutes,
}: ReplyTrackingDependencies): ReplyTracking {
  return {
    async record(reply) {
      const createdAt = clock.now();
      await repository.save({
        ...reply,
        createdAt,
        escalationDueAt: escalationDueAt(createdAt, escalationMinutes),
      });
    },
    rememberAlert: (replyId, alert) => repository.recordAlert(replyId, alert),
  };
}
