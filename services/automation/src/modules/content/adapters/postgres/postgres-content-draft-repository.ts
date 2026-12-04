import type { Pool } from "pg";
import type { TeamMessage } from "../../../team-chat/application/team-chat.ts";
import {
  type ContentDraftRepository,
  DraftNotFoundError,
} from "../../application/content-draft-repository.ts";
import type { ContentChannel } from "../../domain/channel-brief.ts";
import type { ContentDraft, DraftStatus } from "../../domain/content-draft.ts";

const columns = `id, run_id, source_title, source_url, topic, channel, position, title, body,
  examples, status, review_channel, review_message_id, review_content, created_at, reviewed_at,
  reviewed_by, edited, publish_at, scheduler, scheduled_post_id`;

// Postgres's code for a broken unique constraint.
const uniqueViolation = "23505";

interface ContentDraftRow {
  id: string;
  run_id: string;
  source_title: string;
  source_url: string | null;
  topic: string | null;
  channel: ContentChannel;
  position: number;
  title: string;
  body: string;
  examples: string[];
  status: DraftStatus;
  review_channel: string | null;
  review_message_id: string | null;
  review_content: TeamMessage | null;
  created_at: Date;
  reviewed_at: Date | null;
  reviewed_by: string | null;
  edited: boolean;
  publish_at: Date | null;
  scheduler: string | null;
  scheduled_post_id: string | null;
}

export function createPostgresContentDraftRepository(
  database: Pick<Pool, "query">,
): ContentDraftRepository {
  async function find(draftId: string): Promise<ContentDraft | undefined> {
    const result = await database.query<ContentDraftRow>(
      `select ${columns} from content_drafts where id = $1`,
      [draftId],
    );
    const row = result.rows[0];
    return row === undefined ? undefined : toContentDraft(row);
  }

  return {
    find,

    async save(drafts) {
      if (drafts.length === 0) {
        return;
      }
      // One statement, so a step that fails part way saves nothing.
      await database.query(
        `insert into content_drafts (id, run_id, source_title, source_url, topic, channel,
           position, title, body, examples, created_at)
         select id, run_id, source_title, source_url, topic, channel, position, title, body,
           array(select jsonb_array_elements_text(examples)), created_at
         from jsonb_to_recordset($1::jsonb) as draft(id text, run_id text, source_title text,
           source_url text, topic text, channel text, position integer, title text, body text,
           examples jsonb, created_at timestamptz)
         on conflict (id) do nothing`,
        [
          JSON.stringify(
            drafts.map((draft) => ({
              id: draft.id,
              run_id: draft.runId,
              source_title: draft.sourceTitle,
              source_url: draft.sourceUrl,
              topic: draft.topic,
              channel: draft.channel,
              position: draft.position,
              title: draft.title,
              body: draft.body,
              examples: draft.examples,
              created_at: draft.createdAt.toISOString(),
            })),
          ),
        ],
      );
    },

    async recordReviewMessage(draftId, message) {
      const result = await database.query(
        `update content_drafts
         set review_channel = $2, review_message_id = $3, review_content = $4::jsonb
         where id = $1`,
        [draftId, message.channel, message.messageId, JSON.stringify(message.content)],
      );
      if (result.rowCount === 0) {
        throw new DraftNotFoundError(draftId);
      }
    },

    async recordReview(draftId, { decision, title, body, edited, reviewedBy, reviewedAt }) {
      const result = await database.query(
        `update content_drafts
         set status = $2, title = $3, body = $4, edited = $5, reviewed_by = $6, reviewed_at = $7
         where id = $1 and status = 'awaiting'`,
        [draftId, decision, title, body, edited, reviewedBy, reviewedAt],
      );
      if (result.rowCount === 1) {
        return "recorded";
      }
      if ((await find(draftId)) === undefined) {
        throw new DraftNotFoundError(draftId);
      }
      return "already_reviewed";
    },

    async reserveSlot(draftId, slots) {
      const draft = await find(draftId);
      if (draft === undefined) {
        throw new DraftNotFoundError(draftId);
      }
      if (draft.publishAt !== null) {
        return draft.publishAt;
      }
      for (const slot of slots) {
        try {
          const result = await database.query<{ publish_at: Date }>(
            `update content_drafts set publish_at = $2
             where id = $1 and publish_at is null
             returning publish_at`,
            [draftId, slot],
          );
          // Reserved by a retry of the same run in the meantime.
          return result.rows[0]?.publish_at ?? (await find(draftId))?.publishAt ?? null;
        } catch (error) {
          // Another draft on the channel has this slot; try the next one.
          if ((error as { code?: string }).code !== uniqueViolation) {
            throw error;
          }
        }
      }
      return null;
    },

    async recordScheduledPost(draftId, post) {
      const result = await database.query(
        `update content_drafts set scheduler = $2, scheduled_post_id = $3 where id = $1`,
        [draftId, post.scheduler, post.postId],
      );
      if (result.rowCount === 0) {
        throw new DraftNotFoundError(draftId);
      }
    },
  };
}

function toContentDraft(row: ContentDraftRow): ContentDraft {
  return {
    id: row.id,
    runId: row.run_id,
    sourceTitle: row.source_title,
    sourceUrl: row.source_url,
    topic: row.topic,
    channel: row.channel,
    position: row.position,
    title: row.title,
    body: row.body,
    examples: row.examples,
    status: row.status,
    reviewMessage:
      row.review_channel === null || row.review_message_id === null || row.review_content === null
        ? null
        : {
            channel: row.review_channel,
            messageId: row.review_message_id,
            content: row.review_content,
          },
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
    edited: row.edited,
    publishAt: row.publish_at,
    scheduledPost:
      row.scheduler === null || row.scheduled_post_id === null
        ? null
        : { scheduler: row.scheduler, postId: row.scheduled_post_id },
  };
}
