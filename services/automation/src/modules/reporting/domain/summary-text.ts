import { describeRow, formatFigure } from "./format-figures.ts";
import type { ReportSummary, SummaryPick } from "./report-summary.ts";
import type { ReportTable } from "./report-table.ts";
import { rowFor } from "./summary-check.ts";

// The summary as sentences: figures from the table, then the model's note.

export function describeChange(changePercent: number): string {
  const size = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(
    Math.abs(changePercent),
  );
  if (changePercent > 0) {
    return `up ${size}%`;
  }
  return changePercent < 0 ? `down ${size}%` : "unchanged";
}

// "Leads: 37, up 32.1% on last week. Storm searches drove it."
export function describeHeadline(summary: ReportSummary, table: ReportTable): string {
  const leads = table.rows.find((row) => row.channel === "all" && row.metric === "leads");
  const figures =
    leads?.thisWeek == null
      ? "Leads: none recorded."
      : leads.changePercent === null
        ? `Leads: ${formatFigure("leads", leads.thisWeek)}.`
        : `Leads: ${formatFigure("leads", leads.thisWeek)}, ${describeChange(leads.changePercent)} on last week.`;
  return withNote(figures, summary.headlineNote);
}

// "Google Ads leads: 13, up 62.5% on last week. The storm campaign is working."
export function describePick(pick: SummaryPick, table: ReportTable): string {
  const row = rowFor(pick, table);
  const subject = describeRow(pick.channel, pick.metric);
  if (row === undefined || row.thisWeek === null || row.changePercent === null) {
    return withNote(`${subject}.`, pick.note);
  }
  return withNote(
    `${subject}: ${formatFigure(row.metric, row.thisWeek)}, ${describeChange(row.changePercent)} on last week.`,
    pick.note,
  );
}

function withNote(figures: string, note: string): string {
  if (note === "") {
    return figures;
  }
  return `${figures} ${/[.!?]$/.test(note) ? note : `${note}.`}`;
}
