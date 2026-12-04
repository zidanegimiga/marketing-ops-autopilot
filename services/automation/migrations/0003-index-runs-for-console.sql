-- The console lists runs newest first and pages with a (started_at, id) cursor.
create index runs_newest_first on runs (started_at desc, id desc);

-- Steps are shown in the order they first ran. Rows from before this migration
-- all get the same time and fall back to name order.
alter table run_steps add column created_at timestamptz not null default now();
