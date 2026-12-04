import { describe, expect, it } from "vitest";
import { sampleTable } from "../testing/report-repository-contract.ts";
import type { ReportTable } from "./report-table.ts";
import { describeChange, describeHeadline, describePick } from "./summary-text.ts";

const table: ReportTable = {
  ...sampleTable,
  rows: [
    ...sampleTable.rows,
    { channel: "all", metric: "leads", thisWeek: 37, lastWeek: 28, changePercent: 32.1 },
  ],
};

describe("summary text", () => {
  it.each([
    [62.5, "up 62.5%"],
    [-30.6, "down 30.6%"],
    [0, "unchanged"],
  ])("describes a change of %s as %s", (change, text) => {
    expect(describeChange(change)).toBe(text);
  });

  it("writes the headline's figures from the table, then the note", () => {
    expect(
      describeHeadline(
        { headlineNote: "Storm searches drove it", highlights: [], watch: null },
        table,
      ),
    ).toBe("Leads: 37, up 32.1% on last week. Storm searches drove it.");
  });

  it("writes a pick's figures from its row, and leaves out an empty note", () => {
    expect(
      describePick({ channel: "email", metric: "open_rate", note: "Opens eased." }, table),
    ).toBe("Email open rate: 35.5%, down 1.4% on last week. Opens eased.");
    expect(describePick({ channel: "google_ads", metric: "spend", note: "" }, table)).toBe(
      "Google Ads spend: KES 57,926, up 12.7% on last week.",
    );
  });
});
