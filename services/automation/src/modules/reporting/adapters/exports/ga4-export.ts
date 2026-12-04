import type { Channel, Measurement } from "../../domain/measurement.ts";
import type { ReportWeek } from "../../domain/report-week.ts";
import { readCsvTable } from "./csv-table.ts";
import type { ExportFormat } from "./export-format.ts";
import { ExportProblem } from "./export-problem.ts";

const channelColumn = "Session primary channel group (Default Channel Group)";

// GA4's default channel groups. Paid search is Google Ads and paid social is
// Meta Ads, the only ads the business runs.
const channelsByGroup: Readonly<Record<string, Channel>> = {
  "Organic Search": "organic_search",
  "Paid Search": "google_ads",
  "Paid Social": "meta_ads",
  "Organic Social": "organic_social",
  Email: "email",
  Direct: "direct",
  Referral: "referral",
};

// The Traffic acquisition report, exported as CSV. GA4 writes the date range
// in comment lines above the table: "# Start date: 20261123".
export const ga4TrafficAcquisition: ExportFormat = {
  platform: "GA4",
  fileName: "ga4-traffic-acquisition.csv",
  read(contents, week) {
    checkDates(contents, week);
    const table = readCsvTable(contents, [channelColumn, "Sessions", "Key events"]);
    return table.rows.flatMap((row): Measurement[] => {
      const channel = channelsByGroup[row.text(channelColumn)] ?? "other";
      return [
        { channel, metric: "sessions", value: row.number("Sessions") },
        { channel, metric: "key_events", value: row.number("Key events") },
      ];
    });
  },
};

function checkDates(contents: string, week: ReportWeek): void {
  const start = /^# Start date: (\d{4})(\d{2})(\d{2})\s*$/m.exec(contents);
  const end = /^# End date: (\d{4})(\d{2})(\d{2})\s*$/m.exec(contents);
  if (start === null || end === null) {
    throw new ExportProblem("no '# Start date' and '# End date' lines above the table");
  }
  const range = { start: start.slice(1).join("-"), end: end.slice(1).join("-") };
  if (range.start !== week.start || range.end !== week.end) {
    throw new ExportProblem(
      `it covers ${range.start} to ${range.end}, not the week of ${week.start} to ${week.end}`,
    );
  }
}
