import type { Measurement } from "../../domain/measurement.ts";
import type { ReportWeek } from "../../domain/report-week.ts";

// How to read one platform's export. Each format checks that the export covers
// the week asked for and throws an ExportProblem when it cannot be read.
export interface ExportFormat {
  readonly platform: string;
  readonly fileName: string;
  read(contents: string, week: ReportWeek): Measurement[];
}
