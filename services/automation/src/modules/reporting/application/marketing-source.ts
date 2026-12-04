import type { Measurement } from "../domain/measurement.ts";
import type { ReportWeek } from "../domain/report-week.ts";

// One marketing platform: what it measured in a week. Each platform has its
// own adapter, so an export can be replaced by a live API one at a time.
export interface MarketingSource {
  readonly name: string;
  measure(week: ReportWeek): Promise<readonly Measurement[]>;
}
