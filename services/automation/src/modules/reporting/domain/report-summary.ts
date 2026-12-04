import type { Channel } from "./measurement.ts";
import type { ReportMetric } from "./report-table.ts";

// The model picks which rows matter and says what they mean. It never writes
// a figure: every figure in the summary is written from the table, so it
// cannot be wrong, rounded, or attached to the wrong channel.
export interface SummaryPick {
  readonly channel: Channel;
  readonly metric: ReportMetric;
  // What the change means for the business, without digits. Empty when the
  // model's note could not be used.
  readonly note: string;
}

export interface ReportSummary {
  // What drove the change in leads, without digits. The figures come first.
  readonly headlineNote: string;
  readonly highlights: readonly SummaryPick[];
  readonly watch: SummaryPick | null;
}

export type SummaryOutcome =
  | {
      readonly status: "written";
      readonly summary: ReportSummary;
      readonly model: string;
      readonly attempts: number;
      // Problems left after the second try, whose notes or picks were dropped.
      readonly dropped: readonly string[];
    }
  | {
      readonly status: "withheld";
      readonly problems: readonly string[];
      readonly model: string;
      readonly attempts: number;
    };
