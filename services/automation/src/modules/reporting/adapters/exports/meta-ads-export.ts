import type { Measurement } from "../../domain/measurement.ts";
import { readCsvTable } from "./csv-table.ts";
import type { ExportFormat } from "./export-format.ts";
import { ExportProblem } from "./export-problem.ts";

const spendColumn = "Amount spent (KES)";

// Ads Manager's campaign export. Every row carries the reporting dates, and the
// spend column names the account's currency, so an account in another
// currency fails at the header.
export const metaAdsCampaigns: ExportFormat = {
  platform: "Meta Ads",
  fileName: "meta-ads-campaigns.csv",
  read(contents, week) {
    const table = readCsvTable(contents, [
      "Reporting starts",
      "Reporting ends",
      "Campaign name",
      "Impressions",
      "Link clicks",
      spendColumn,
    ]);
    return table.rows
      .filter((row) => row.text("Campaign name") !== "")
      .flatMap((row): Measurement[] => {
        const starts = row.text("Reporting starts");
        const ends = row.text("Reporting ends");
        if (starts !== week.start || ends !== week.end) {
          throw new ExportProblem(
            `line ${row.line}: it covers ${starts} to ${ends}, not the week of ${week.start} to ${week.end}`,
          );
        }
        return [
          { channel: "meta_ads", metric: "spend", value: row.number(spendColumn) },
          { channel: "meta_ads", metric: "impressions", value: row.number("Impressions") },
          { channel: "meta_ads", metric: "clicks", value: row.number("Link clicks") },
        ];
      });
  },
};
