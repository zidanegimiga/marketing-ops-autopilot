-- One report per week. Saving a week again replaces its rows and clears its
-- summary, so the stored report always matches the latest table.
create table weekly_reports (
  week_start date primary key,
  week_end date not null,
  compared_with_start date not null,
  compared_with_end date not null,
  run_id text not null,
  summary jsonb,
  saved_at timestamptz not null
);

-- Long rows, one per channel and metric: the shape a sheet or a dashboard
-- filters and charts without reshaping.
create table weekly_report_rows (
  week_start date not null references weekly_reports (week_start) on delete cascade,
  position integer not null,
  channel text not null,
  metric text not null,
  this_week numeric,
  last_week numeric,
  change_percent numeric,
  primary key (week_start, channel, metric)
);
