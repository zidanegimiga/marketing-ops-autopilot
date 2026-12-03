create table runs (
  id uuid primary key default gen_random_uuid(),
  workflow text not null,
  trigger_key text not null,
  input jsonb not null,
  status text not null check (status in ('running', 'succeeded', 'dead_lettered')),
  failed_step text,
  failure_reason text,
  minutes_saved integer not null default 0 check (minutes_saved >= 0),
  started_at timestamptz not null,
  finished_at timestamptz,
  constraint runs_one_run_per_trigger unique (workflow, trigger_key)
);

create index runs_dead_letters on runs (started_at desc) where status = 'dead_lettered';

create table run_steps (
  run_id uuid not null references runs (id) on delete cascade,
  name text not null,
  idempotency_key text not null unique,
  status text not null check (status in ('succeeded', 'failed')),
  output jsonb not null default 'null',
  attempts integer not null check (attempts >= 1),
  last_error text,
  updated_at timestamptz not null default now(),
  primary key (run_id, name)
);
