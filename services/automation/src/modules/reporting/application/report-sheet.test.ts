import { describe, expect, it } from "vitest";
import { sampleTable } from "../testing/report-repository-contract.ts";
import { reportSheetHeader, reportSheetRows } from "./report-sheet.ts";

describe("reportSheetRows", () => {
  it("writes one line per week, channel and metric, with empty cells for missing figures", () => {
    const totals = {
      ...sampleTable,
      rows: [
        { channel: "all", metric: "leads", thisWeek: 37, lastWeek: 28, changePercent: 32.1 },
      ] as const,
    };

    expect(reportSheetRows([sampleTable, totals])).toEqual([
      [
        "2026-11-30",
        0,
        "2026-12-06",
        "Google Ads",
        "google_ads",
        "Spend",
        "spend",
        "kes",
        57_926,
        51_403,
        12.7,
      ],
      [
        "2026-11-30",
        0,
        "2026-12-06",
        "Email",
        "email",
        "Open rate",
        "open_rate",
        "percent",
        35.5,
        36,
        -1.4,
      ],
      ["2026-11-30", 0, "2026-12-06", "Referral", "referral", "Leads", "leads", "count", 1, "", ""],
      [
        "2026-11-30",
        0,
        "2026-12-06",
        "All channels",
        "all",
        "Leads",
        "leads",
        "count",
        37,
        28,
        32.1,
      ],
    ]);
  });

  it("counts weeks back from the latest week, gaps included", () => {
    const week = (start: string) => ({ ...sampleTable, week: { start, end: start } });

    const weeksAgo = reportSheetRows([
      week("2026-11-09"),
      week("2026-11-23"),
      week("2026-11-30"),
    ]).map((row) => row[1]);

    expect([...new Set(weeksAgo)]).toEqual([3, 1, 0]);
  });

  it("has a header cell for every column", () => {
    expect(
      reportSheetRows([sampleTable]).every((row) => row.length === reportSheetHeader.length),
    ).toBe(true);
  });
});
