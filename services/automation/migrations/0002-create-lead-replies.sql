create table lead_replies (
  id text primary key,
  rep_id text not null,
  rep_name text not null,
  channel text not null check (channel in ('email', 'text_message')),
  recipient_name text,
  recipient_email text,
  recipient_phone text,
  subject text,
  body text not null,
  status text not null default 'awaiting' check (status in ('awaiting', 'sent')),
  alert_channel text,
  alert_message_id text,
  -- The alert as posted, so it can be shown again with the buttons replaced.
  alert_content jsonb,
  created_at timestamptz not null,
  escalation_due_at timestamptz not null,
  escalated_at timestamptz,
  sent_at timestamptz,
  sent_by text,
  check ((status = 'sent') = (sent_at is not null))
);

-- What the escalation check reads every minute.
create index lead_replies_due_for_escalation on lead_replies (escalation_due_at)
  where status = 'awaiting' and escalated_at is null and alert_message_id is not null;
