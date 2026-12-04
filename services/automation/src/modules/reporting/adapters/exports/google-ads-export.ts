import type { Measurement } from "../../domain/measurement.ts";
import type { CalendarDate, ReportWeek } from "../../domain/report-week.ts";
import { readCsvTable } from "./csv-table.ts";
import type { ExportFormat } from "./export-format.ts";
import { ExportProblem } from "./export-problem.ts";

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// The campaign report downloaded as CSV: a title line, the date range, then
// one row per campaign and "Total:" rows that are left out here.
export const googleAdsCampaigns: ExportFormat = {
  platform: "Google Ads",
  fileName: "google-ads-campaigns.csv",
  read(contents, week) {
    const table = readCsvTable(contents, ["Campaign", "Currency code", "Impr.", "Clicks", "Cost"]);
    checkDates(
      table.preamble.map((record) => record.join(",")),
      week,
    );
    return table.rows
      .filter((row) => !row.text("Campaign").startsWith("Total:"))
      .flatMap((row): Measurement[] => {
        if (row.text("Currency code") !== "KES") {
          throw new ExportProblem(
            `line ${row.line}: costs are in ${row.text("Currency code") || "no currency"}, not KES`,
          );
        }
        return [
          { channel: "google_ads", metric: "spend", value: row.number("Cost") },
          { channel: "google_ads", metric: "impressions", value: row.number("Impr.") },
          { channel: "google_ads", metric: "clicks", value: row.number("Clicks") },
        ];
      });
  },
};

// "November 23, 2026 - November 29, 2026"
function checkDates(preamble: readonly string[], week: ReportWeek): void {
  const pattern = /^(\w+) (\d{1,2}), ?(\d{4}) - (\w+) (\d{1,2}), ?(\d{4})$/;
  const match = preamble.map((line) => pattern.exec(line)).find((found) => found !== null);
  if (match === undefined || match === null) {
    throw new ExportProblem("no date range line, such as 'November 23, 2026 - November 29, 2026'");
  }
  const [, startMonth, startDay, startYear, endMonth, endDay, endYear] = match;
  const start = toDate(startMonth, startDay, startYear);
  const end = toDate(endMonth, endDay, endYear);
  if (start !== week.start || end !== week.end) {
    throw new ExportProblem(
      `it covers ${start} to ${end}, not the week of ${week.start} to ${week.end}`,
    );
  }
}

function toDate(
  month: string | undefined,
  day: string | undefined,
  year: string | undefined,
): CalendarDate {
  const monthNumber = months.indexOf(month ?? "") + 1;
  if (monthNumber === 0) {
    throw new ExportProblem(`"${month}" in the date range is not a month`);
  }
  return `${year}-${String(monthNumber).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
