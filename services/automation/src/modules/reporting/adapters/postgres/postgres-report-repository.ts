import type { Pool } from "pg";
import { ReportNotFoundError, type ReportRepository } from "../../application/report-repository.ts";
import type { SummaryOutcome } from "../../domain/report-summary.ts";
import type {
  ReportChannel,
  ReportMetric,
  ReportRow,
  ReportTable,
} from "../../domain/report-table.ts";

interface ReportRecord {
  week_start: string;
  week_end: string;
  compared_with_start: string;
  compared_with_end: string;
  run_id: string;
  summary: SummaryOutcome | null;
  saved_at: Date;
}

interface RowRecord {
  channel: ReportChannel;
  metric: ReportMetric;
  // pg answers numeric columns as text to keep their precision.
  this_week: string | null;
  last_week: string | null;
  change_percent: string | null;
}

export function createPostgresReportRepository(pool: Pool): ReportRepository {
  return {
    async saveTable(table, runId, savedAt) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        // Deleting the report removes its rows with it.
        await client.query("delete from weekly_reports where week_start = $1", [table.week.start]);
        await client.query(
          `insert into weekly_reports (week_start, week_end, compared_with_start, compared_with_end,
             run_id, saved_at)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            table.week.start,
            table.week.end,
            table.comparedWith.start,
            table.comparedWith.end,
            runId,
            savedAt,
          ],
        );
        await client.query(
          `insert into weekly_report_rows
             (week_start, position, channel, metric, this_week, last_week, change_percent)
           select $1, position, channel, metric, this_week, last_week, change_percent
           from unnest($2::integer[], $3::text[], $4::text[], $5::numeric[], $6::numeric[],
             $7::numeric[]) as row (position, channel, metric, this_week, last_week, change_percent)`,
          [
            table.week.start,
            table.rows.map((_row, index) => index),
            table.rows.map((row) => row.channel),
            table.rows.map((row) => row.metric),
            table.rows.map((row) => row.thisWeek),
            table.rows.map((row) => row.lastWeek),
            table.rows.map((row) => row.changePercent),
          ],
        );
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },

    async saveSummary(weekStart, summary) {
      const result = await pool.query(
        "update weekly_reports set summary = $2 where week_start = $1",
        [weekStart, JSON.stringify(summary)],
      );
      if (result.rowCount === 0) {
        throw new ReportNotFoundError(weekStart);
      }
    },

    async find(weekStart) {
      // Dates as text: pg would otherwise turn them into midnight in the
      // server's own time zone.
      const reports = await pool.query<ReportRecord>(
        `select week_start::text, week_end::text, compared_with_start::text,
           compared_with_end::text, run_id, summary, saved_at
         from weekly_reports where week_start = $1`,
        [weekStart],
      );
      const report = reports.rows[0];
      if (report === undefined) {
        return undefined;
      }
      const rows = await pool.query<RowRecord>(
        `select channel, metric, this_week, last_week, change_percent
         from weekly_report_rows where week_start = $1 order by position`,
        [weekStart],
      );
      return {
        table: toReportTable(report, rows.rows),
        summary: report.summary,
        runId: report.run_id,
        savedAt: report.saved_at,
      };
    },

    async listTables() {
      const reports = await pool.query<ReportRecord>(
        `select week_start::text, week_end::text, compared_with_start::text,
           compared_with_end::text, run_id, summary, saved_at
         from weekly_reports order by week_start`,
      );
      const rows = await pool.query<RowRecord & { week_start: string }>(
        `select week_start::text, channel, metric, this_week, last_week, change_percent
         from weekly_report_rows order by week_start, position`,
      );
      return reports.rows.map((report) =>
        toReportTable(
          report,
          rows.rows.filter((row) => row.week_start === report.week_start),
        ),
      );
    },
  };
}

function toReportTable(report: ReportRecord, rows: readonly RowRecord[]): ReportTable {
  return {
    week: { start: report.week_start, end: report.week_end },
    comparedWith: { start: report.compared_with_start, end: report.compared_with_end },
    rows: rows.map(toReportRow),
  };
}

function toReportRow(row: RowRecord): ReportRow {
  return {
    channel: row.channel,
    metric: row.metric,
    thisWeek: toNumber(row.this_week),
    lastWeek: toNumber(row.last_week),
    changePercent: toNumber(row.change_percent),
  };
}

function toNumber(value: string | null): number | null {
  return value === null ? null : Number(value);
}
