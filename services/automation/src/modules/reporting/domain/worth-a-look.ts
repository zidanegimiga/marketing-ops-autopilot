import type { Channel } from "./measurement.ts";
import type { ReportRow, ReportTable } from "./report-table.ts";

export interface ChannelRow extends ReportRow {
  readonly channel: Channel;
  readonly thisWeek: number;
  readonly changePercent: number;
}

// Rows the summary can talk about: one channel, with a figure this week and a
// change on last week. The "all" rows are the headline's.
export function reportableRows(table: ReportTable): ChannelRow[] {
  return table.rows.filter(
    (row): row is ChannelRow =>
      row.channel !== "all" && row.thisWeek !== null && row.changePercent !== null,
  );
}

// Smaller moves than this are a normal week's noise.
export const noticeablePercent = 10;

// The row the owner should look at: the channel that lost the most leads or,
// when no channel lost leads, the one whose cost per lead rose most. Either
// must move by a noticeable amount. Leads are ranked by how many were lost,
// so a channel going from two leads to one does not outrank one losing five.
// It is a rule, so it is worked out here rather than left to the model.
export function rowWorthALook(table: ReportTable): ChannelRow | undefined {
  const rows = reportableRows(table);
  const fewerLeads = rows.filter(
    (row) => row.metric === "leads" && row.changePercent <= -noticeablePercent,
  );
  const dearerLeads = rows.filter(
    (row) => row.metric === "cost_per_lead" && row.changePercent >= noticeablePercent,
  );
  return (
    largest(fewerLeads, (row) => (row.lastWeek ?? 0) - row.thisWeek) ??
    largest(dearerLeads, (row) => row.changePercent)
  );
}

function largest(
  rows: readonly ChannelRow[],
  size: (row: ChannelRow) => number,
): ChannelRow | undefined {
  return rows.reduce<ChannelRow | undefined>(
    (worst, row) => (worst === undefined || size(row) > size(worst) ? row : worst),
    undefined,
  );
}
