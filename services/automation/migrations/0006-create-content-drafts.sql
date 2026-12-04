create table content_drafts (
  id text primary key,
  run_id text not null,
  source_title text not null,
  source_url text,
  topic text,
  channel text not null check (channel in ('linkedin', 'newsletter', 'email')),
  position integer not null check (position > 0),
  title text not null,
  body text not null,
  -- Ids of the approved pieces shown to the model as examples.
  examples text[] not null default '{}',
  status text not null default 'awaiting' check (status in ('awaiting', 'approved', 'rejected')),
  review_channel text,
  review_message_id text,
  -- The review message as posted, so it can be shown again without buttons.
  review_content jsonb,
  created_at timestamptz not null,
  reviewed_at timestamptz,
  reviewed_by text,
  edited boolean not null default false,
  unique (run_id, channel, position),
  check ((status = 'awaiting') = (reviewed_at is null))
);
