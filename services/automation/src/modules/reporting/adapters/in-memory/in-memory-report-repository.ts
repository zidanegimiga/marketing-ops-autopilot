import {
  ReportNotFoundError,
  type ReportRepository,
  type StoredReport,
} from "../../application/report-repository.ts";

export function createInMemoryReportRepository(): ReportRepository {
  const reportsByWeek = new Map<string, StoredReport>();
  return {
    async saveTable(table, runId, savedAt) {
      reportsByWeek.set(table.week.start, { table, summary: null, runId, savedAt });
    },
    async saveSummary(weekStart, summary) {
      const report = reportsByWeek.get(weekStart);
      if (report === undefined) {
        throw new ReportNotFoundError(weekStart);
      }
      reportsByWeek.set(weekStart, { ...report, summary });
    },
    async find(weekStart) {
      return reportsByWeek.get(weekStart);
    },
  };
}
