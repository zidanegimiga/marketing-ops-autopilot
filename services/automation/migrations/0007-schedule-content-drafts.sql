-- When an approved draft goes out, and the scheduler's post for it.
alter table content_drafts
  add column publish_at timestamptz,
  add column scheduler text,
  add column scheduled_post_id text;

-- One post per channel per slot, so two approvals at the same moment cannot
-- take the same slot.
create unique index content_drafts_channel_publish_at on content_drafts (channel, publish_at);
