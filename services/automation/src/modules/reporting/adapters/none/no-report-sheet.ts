import type { ReportSheet } from "../../application/report-sheet.ts";

// For running without a Google account: the step records that it skipped.
export function createNoReportSheet(): ReportSheet {
  return {
    async replaceRows() {
      return { status: "skipped", reason: "REPORT_SHEET is none" };
    },
  };
}
