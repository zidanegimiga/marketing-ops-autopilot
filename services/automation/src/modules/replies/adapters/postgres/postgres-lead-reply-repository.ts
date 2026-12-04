import type { Pool } from "pg";
import type { TeamMessage } from "../../../team-chat/application/team-chat.ts";
import {
  type LeadReplyRepository,
  ReplyNotFoundError,
} from "../../application/lead-reply-repository.ts";
import type { LeadReply, ReplyChannel, ReplyStatus } from "../../domain/lead-reply.ts";

const columns = `id, rep_id, rep_name, channel, recipient_name, recipient_email, recipient_phone,
  subject, body, status, alert_channel, alert_message_id, alert_content, created_at, escalation_due_at,
  escalated_at, sent_at, sent_by`;

interface LeadReplyRow {
  id: string;
  rep_id: string;
  rep_name: string;
  channel: ReplyChannel;
  recipient_name: string | null;
  recipient_email: string | null;
  recipient_phone: string | null;
  subject: string | null;
  body: string;
  status: ReplyStatus;
  alert_channel: string | null;
  alert_message_id: string | null;
  alert_content: TeamMessage | null;
  created_at: Date;
  escalation_due_at: Date;
  escalated_at: Date | null;
  sent_at: Date | null;
  sent_by: string | null;
}

export function createPostgresLeadReplyRepository(
  database: Pick<Pool, "query">,
): LeadReplyRepository {
  async function find(replyId: string): Promise<LeadReply | undefined> {
    const result = await database.query<LeadReplyRow>(
      `select ${columns} from lead_replies where id = $1`,
      [replyId],
    );
    const row = result.rows[0];
    return row === undefined ? undefined : toLeadReply(row);
  }

  async function update(replyId: string, setClause: string, values: unknown[]): Promise<void> {
    const result = await database.query(`update lead_replies set ${setClause} where id = $1`, [
      replyId,
      ...values,
    ]);
    if (result.rowCount === 0) {
      throw new ReplyNotFoundError(replyId);
    }
  }

  return {
    find,

    async save(reply) {
      await database.query(
        `insert into lead_replies (id, rep_id, rep_name, channel, recipient_name, recipient_email,
           recipient_phone, subject, body, created_at, escalation_due_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (id) do nothing`,
        [
          reply.id,
          reply.repId,
          reply.repName,
          reply.channel,
          reply.recipient.name,
          reply.recipient.email,
          reply.recipient.phone,
          reply.subject,
          reply.body,
          reply.createdAt,
          reply.escalationDueAt,
        ],
      );
      const saved = await find(reply.id);
      if (saved === undefined) {
        throw new ReplyNotFoundError(reply.id);
      }
      return saved;
    },

    async recordAlert(replyId, alert) {
      await update(
        replyId,
        "alert_channel = $2, alert_message_id = $3, alert_content = $4::jsonb",
        [alert.channel, alert.messageId, JSON.stringify(alert.content)],
      );
    },

    async markSent(replyId, { subject, body, sentBy, sentAt }) {
      const result = await database.query(
        `update lead_replies
         set status = 'sent', subject = $2, body = $3, sent_by = $4, sent_at = $5
         where id = $1 and status = 'awaiting'`,
        [replyId, subject, body, sentBy, sentAt],
      );
      if (result.rowCount === 1) {
        return "marked";
      }
      if ((await find(replyId)) === undefined) {
        throw new ReplyNotFoundError(replyId);
      }
      return "already_sent";
    },

    async markEscalated(replyId, escalatedAt) {
      await update(replyId, "escalated_at = $2", [escalatedAt]);
    },

    async listDueForEscalation(now, limit) {
      const result = await database.query<LeadReplyRow>(
        `select ${columns} from lead_replies
         where status = 'awaiting' and escalated_at is null and alert_message_id is not null
           and escalation_due_at <= $1
         order by escalation_due_at
         limit $2`,
        [now, limit],
      );
      return result.rows.map(toLeadReply);
    },
  };
}

function toLeadReply(row: LeadReplyRow): LeadReply {
  return {
    id: row.id,
    repId: row.rep_id,
    repName: row.rep_name,
    channel: row.channel,
    recipient: {
      name: row.recipient_name,
      email: row.recipient_email,
      phone: row.recipient_phone,
    },
    subject: row.subject,
    body: row.body,
    status: row.status,
    alert:
      row.alert_channel === null || row.alert_message_id === null || row.alert_content === null
        ? null
        : {
            channel: row.alert_channel,
            messageId: row.alert_message_id,
            content: row.alert_content,
          },
    createdAt: row.created_at,
    escalationDueAt: row.escalation_due_at,
    escalatedAt: row.escalated_at,
    sentAt: row.sent_at,
    sentBy: row.sent_by,
  };
}
