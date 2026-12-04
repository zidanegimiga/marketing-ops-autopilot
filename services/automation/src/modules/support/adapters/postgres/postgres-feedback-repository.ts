import type { Pool } from "pg";
import type { TeamMessage } from "../../../team-chat/application/team-chat.ts";
import {
  FeedbackNotFoundError,
  type FeedbackRepository,
} from "../../application/feedback-repository.ts";
import type {
  FeedbackItem,
  FeedbackKind,
  FeedbackTopic,
  Sentiment,
} from "../../domain/feedback.ts";
import type {
  FeedbackRecord,
  FeedbackResponse,
  StoredReply,
} from "../../domain/feedback-record.ts";

const columns = `id, kind, source, customer_name, customer_email, customer_phone, rating, subject,
  text, reference, received_at, sentiment, topic, urgent, summary, corrections, reply,
  customer_contact_id, alert_channel, alert_message_id, alert_content, created_at, responded_at,
  responded_by, response_kind, response_subject, response_body`;

interface FeedbackRow {
  id: string;
  kind: FeedbackKind;
  source: FeedbackItem["source"];
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  rating: number | null;
  subject: string | null;
  text: string;
  reference: string | null;
  received_at: Date;
  sentiment: Sentiment;
  topic: FeedbackTopic;
  urgent: boolean;
  summary: string;
  corrections: string[];
  reply: StoredReply;
  customer_contact_id: string | null;
  alert_channel: string | null;
  alert_message_id: string | null;
  alert_content: TeamMessage | null;
  created_at: Date;
  responded_at: Date | null;
  responded_by: string | null;
  response_kind: FeedbackResponse["kind"] | null;
  response_subject: string | null;
  response_body: string | null;
}

export function createPostgresFeedbackRepository(
  database: Pick<Pool, "query">,
): FeedbackRepository {
  return {
    async save({ id, item, classification, corrections, reply, customerContactId, createdAt }) {
      await database.query(
        `insert into feedback_items (id, kind, source, customer_name, customer_email,
           customer_phone, rating, subject, text, reference, received_at, sentiment, topic,
           urgent, summary, corrections, reply, customer_contact_id, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
           $17::jsonb, $18, $19)
         on conflict (id) do nothing`,
        [
          id,
          item.kind,
          item.source,
          item.customer.name ?? null,
          item.customer.email ?? null,
          item.customer.phone ?? null,
          item.rating ?? null,
          item.subject ?? null,
          item.text,
          item.reference ?? null,
          item.receivedAt,
          classification.sentiment,
          classification.topic,
          classification.urgent,
          classification.summary,
          corrections,
          JSON.stringify(reply),
          customerContactId,
          createdAt,
        ],
      );
    },

    async find(feedbackId) {
      const result = await database.query<FeedbackRow>(
        `select ${columns} from feedback_items where id = $1`,
        [feedbackId],
      );
      const row = result.rows[0];
      return row === undefined ? undefined : toRecord(row);
    },

    async listReceivedBetween(from, to) {
      const result = await database.query<FeedbackRow>(
        `select ${columns} from feedback_items
         where received_at >= $1 and received_at < $2
         order by received_at, id`,
        [from, to],
      );
      return result.rows.map(toRecord);
    },

    async recordAlert(feedbackId, alert) {
      const result = await database.query(
        `update feedback_items
         set alert_channel = $2, alert_message_id = $3, alert_content = $4::jsonb
         where id = $1`,
        [feedbackId, alert.channel, alert.messageId, JSON.stringify(alert.content)],
      );
      if (result.rowCount === 0) {
        throw new FeedbackNotFoundError(feedbackId);
      }
    },

    async recordResponse(feedbackId, response) {
      const result = await database.query(
        `update feedback_items
         set responded_at = $2, responded_by = $3, response_kind = $4, response_subject = $5,
           response_body = $6
         where id = $1 and responded_at is null`,
        [
          feedbackId,
          response.respondedAt,
          response.respondedBy,
          response.kind,
          response.subject,
          response.body,
        ],
      );
      if (result.rowCount === 1) {
        return "recorded";
      }
      const exists = await database.query("select 1 from feedback_items where id = $1", [
        feedbackId,
      ]);
      if (exists.rowCount === 0) {
        throw new FeedbackNotFoundError(feedbackId);
      }
      return "already_responded";
    },
  };
}

function toRecord(row: FeedbackRow): FeedbackRecord {
  const customer = {
    ...(row.customer_name === null ? {} : { name: row.customer_name }),
    ...(row.customer_email === null ? {} : { email: row.customer_email }),
    ...(row.customer_phone === null ? {} : { phone: row.customer_phone }),
  };
  return {
    id: row.id,
    item: {
      kind: row.kind,
      source: row.source,
      customer,
      ...(row.rating === null ? {} : { rating: row.rating }),
      ...(row.subject === null ? {} : { subject: row.subject }),
      text: row.text,
      receivedAt: row.received_at.toISOString(),
      ...(row.reference === null ? {} : { reference: row.reference }),
    },
    classification: {
      sentiment: row.sentiment,
      topic: row.topic,
      urgent: row.urgent,
      summary: row.summary,
    },
    corrections: row.corrections,
    reply: row.reply,
    customerContactId: row.customer_contact_id,
    alert:
      row.alert_channel === null || row.alert_message_id === null || row.alert_content === null
        ? null
        : {
            channel: row.alert_channel,
            messageId: row.alert_message_id,
            content: row.alert_content,
          },
    response:
      row.responded_at === null || row.responded_by === null || row.response_kind === null
        ? null
        : {
            kind: row.response_kind,
            respondedBy: row.responded_by,
            respondedAt: row.responded_at,
            subject: row.response_subject,
            body: row.response_body,
          },
    createdAt: row.created_at,
  };
}
