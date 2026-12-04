import { channelLabels } from "../domain/measurement.ts";
import { metricDetails, type ReportTable } from "../domain/report-table.ts";

export type ReportSheetUpdate =
  | { readonly status: "written"; readonly rows: number }
  | { readonly status: "skipped"; readonly reason: string };

// A copy of every stored report table for the dashboard. Each update
// replaces the whole copy, so it is right whatever it held before.
export interface ReportSheet {
  replaceRows(tables: readonly ReportTable[]): Promise<ReportSheetUpdate>;
}

export const reportSheetTitle = "Report rows";

export const reportSheetHeader = [
  "Week start",
  "Weeks ago",
  "Week end",
  "Channel",
  "Channel id",
  "Metric",
  "Metric id",
  "Unit",
  "This week",
  "Last week",
  "Change percent",
] as const;

export type SheetCell = string | number;

const weekInMilliseconds = 7 * 24 * 60 * 60 * 1000;

// One line per week, channel and metric, oldest week first. A missing figure
// is an empty cell, which a dashboard leaves out of sums and averages.
// "Weeks ago" counts back from the latest week in the sheet, which is 0, so a
// dashboard can show the latest week or the last few without date maths.
export function reportSheetRows(tables: readonly ReportTable[]): SheetCell[][] {
  const latest = Math.max(...tables.map((table) => Date.parse(table.week.start)));
  return tables.flatMap((table) =>
    table.rows.map((row) => [
      table.week.start,
      Math.round((latest - Date.parse(table.week.start)) / weekInMilliseconds),
      table.week.end,
      row.channel === "all" ? "All channels" : channelLabels[row.channel],
      row.channel,
      metricDetails[row.metric].label,
      row.metric,
      metricDetails[row.metric].unit,
      row.thisWeek ?? "",
      row.lastWeek ?? "",
      row.changePercent ?? "",
    ]),
  );
}
