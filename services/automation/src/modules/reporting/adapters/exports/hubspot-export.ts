import type { Channel, Measurement } from "../../domain/measurement.ts";
import { isCalendarDate, isInWeek } from "../../domain/report-week.ts";
import { readCsvTable } from "./csv-table.ts";
import type { ExportFormat } from "./export-format.ts";
import { ExportProblem } from "./export-problem.ts";

const sourceColumn = "Original Traffic Source";

const channelsBySource: Readonly<Record<string, Channel>> = {
  "Organic Search": "organic_search",
  "Paid Search": "google_ads",
  "Paid Social": "meta_ads",
  "Social Media": "organic_social",
  "Email Marketing": "email",
  "Direct Traffic": "direct",
  Referrals: "referral",
};

// A contacts export, one row per contact. Each contact created in the week is
// a lead, counted by where it first came from.
export const hubspotContacts: ExportFormat = {
  platform: "HubSpot",
  fileName: "hubspot-contacts.csv",
  read(contents, week) {
    const table = readCsvTable(contents, ["Record ID", "Create Date", sourceColumn]);
    const leads = table.rows.filter((row) => {
      const created = row.text("Create Date").slice(0, 10);
      if (!isCalendarDate(created)) {
        throw new ExportProblem(
          `line ${row.line}: "Create Date" is "${row.text("Create Date")}", not a date such as 2026-11-24 09:15`,
        );
      }
      return isInWeek(created, week);
    });
    // A roofing business with no new contacts in a week is far less likely
    // than an export for the wrong dates.
    if (leads.length === 0) {
      throw new ExportProblem(
        `no contacts created between ${week.start} and ${week.end}; is this the export for that week?`,
      );
    }
    return leads.map(
      (row): Measurement => ({
        channel: channelsBySource[row.text(sourceColumn)] ?? "other",
        metric: "leads",
        value: 1,
      }),
    );
  },
};
