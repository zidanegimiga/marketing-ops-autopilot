import {
  type LeadReplyRepository,
  ReplyNotFoundError,
} from "../../application/lead-reply-repository.ts";
import type { LeadReply } from "../../domain/lead-reply.ts";

export function createInMemoryLeadReplyRepository(): LeadReplyRepository {
  const replies = new Map<string, LeadReply>();

  function existing(replyId: string): LeadReply {
    const reply = replies.get(replyId);
    if (reply === undefined) {
      throw new ReplyNotFoundError(replyId);
    }
    return reply;
  }

  return {
    async save(newReply) {
      const saved = replies.get(newReply.id);
      if (saved !== undefined) {
        return saved;
      }
      const reply: LeadReply = {
        ...newReply,
        status: "awaiting",
        alert: null,
        escalatedAt: null,
        sentAt: null,
        sentBy: null,
      };
      replies.set(reply.id, reply);
      return reply;
    },
    async find(replyId) {
      return replies.get(replyId);
    },
    async recordAlert(replyId, alert) {
      replies.set(replyId, { ...existing(replyId), alert });
    },
    async markSent(replyId, { subject, body, sentBy, sentAt }) {
      const reply = existing(replyId);
      if (reply.status === "sent") {
        return "already_sent";
      }
      replies.set(replyId, { ...reply, status: "sent", subject, body, sentBy, sentAt });
      return "marked";
    },
    async markEscalated(replyId, escalatedAt) {
      replies.set(replyId, { ...existing(replyId), escalatedAt });
    },
    async listDueForEscalation(now, limit) {
      return [...replies.values()]
        .filter(
          (reply) =>
            reply.status === "awaiting" &&
            reply.escalatedAt === null &&
            reply.alert !== null &&
            reply.escalationDueAt.getTime() <= now.getTime(),
        )
        .sort((first, second) => first.escalationDueAt.getTime() - second.escalationDueAt.getTime())
        .slice(0, limit);
    },
  };
}
