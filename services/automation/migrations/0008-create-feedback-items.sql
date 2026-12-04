-- Reviews and support emails as triaged: what came in, how it was read, the
-- drafted reply, and where it was posted for the team.
create table feedback_items (
  id text primary key,
  kind text not null check (kind in ('review', 'support_email')),
  source text not null,
  customer_name text,
  customer_email text,
  customer_phone text,
  rating integer check (rating between 1 and 5),
  subject text,
  text text not null,
  reference text,
  received_at timestamptz not null,
  sentiment text not null check (sentiment in ('negative', 'neutral', 'positive')),
  topic text not null,
  urgent boolean not null,
  summary text not null,
  -- The rating rules that changed the model's reading.
  corrections text[] not null default '{}',
  -- The drafted reply and its sources, or the problems that withheld it.
  reply jsonb not null,
  customer_contact_id text,
  alert_channel text,
  alert_message_id text,
  -- The alert as posted, so it can be shown again with the buttons replaced.
  alert_content jsonb,
  created_at timestamptz not null
);

-- The weekly report counts items by the week they arrived.
create index feedback_items_by_received_at on feedback_items (received_at);
