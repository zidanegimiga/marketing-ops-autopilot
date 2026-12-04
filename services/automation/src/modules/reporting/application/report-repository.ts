import type { SummaryOutcome } from "../domain/report-summary.ts";
import type { ReportTable } from "../domain/report-table.ts";
import type { CalendarDate } from "../domain/report-week.ts";

export interface StoredReport {
  readonly table: ReportTable;
  readonly summary: SummaryOutcome | null;
  // The run that built it.
  readonly runId: string;
  readonly savedAt: Date;
}

export class ReportNotFoundError extends Error {
  constructor(weekStart: CalendarDate) {
    super(`No report for the week of ${weekStart}`);
    this.name = "ReportNotFoundError";
  }
}

// One report per week. The sheet and the dashboard read the stored table, so
// a week reported twice keeps only the latest table.
export interface ReportRepository {
  // Replaces any report for the same week, summary included.
  saveTable(table: ReportTable, runId: string, savedAt: Date): Promise<void>;
  saveSummary(weekStart: CalendarDate, summary: SummaryOutcome): Promise<void>;
  find(weekStart: CalendarDate): Promise<StoredReport | undefined>;
  // Every stored table, oldest week first, rows in their table order.
  listTables(): Promise<ReportTable[]>;
}
