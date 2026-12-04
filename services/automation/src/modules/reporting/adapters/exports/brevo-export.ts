import type { Measurement } from "../../domain/measurement.ts";
import { isCalendarDate, isInWeek } from "../../domain/report-week.ts";
import { readCsvTable } from "./csv-table.ts";
import type { ExportFormat } from "./export-format.ts";
import { ExportProblem } from "./export-problem.ts";

// The email campaigns list exported with its statistics. Only campaigns sent
// in the week count; a week without a campaign is normal.
export const brevoCampaigns: ExportFormat = {
  platform: "Brevo",
  fileName: "brevo-campaigns.csv",
  read(contents, week) {
    const table = readCsvTable(contents, [
      "Campaign name",
      "Sent date",
      "Delivered",
      "Unique opens",
      "Unique clicks",
    ]);
    return table.rows
      .filter((row) => {
        const sent = row.text("Sent date").slice(0, 10);
        if (!isCalendarDate(sent)) {
          throw new ExportProblem(
            `line ${row.line}: "Sent date" is "${row.text("Sent date")}", not a date such as 2026-11-25 08:00`,
          );
        }
        return isInWeek(sent, week);
      })
      .flatMap((row): Measurement[] => [
        { channel: "email", metric: "emails_delivered", value: row.number("Delivered") },
        { channel: "email", metric: "email_opens", value: row.number("Unique opens") },
        { channel: "email", metric: "email_clicks", value: row.number("Unique clicks") },
      ]);
  },
};
