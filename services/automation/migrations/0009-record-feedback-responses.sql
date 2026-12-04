-- The first response to a feedback item: who answered, when, how, and the
-- text that went out. Recorded once.
alter table feedback_items
  add column responded_at timestamptz,
  add column responded_by text,
  add column response_kind text check (response_kind in ('emailed', 'marked_replied')),
  add column response_subject text,
  add column response_body text,
  add check ((responded_at is null) = (response_kind is null));
