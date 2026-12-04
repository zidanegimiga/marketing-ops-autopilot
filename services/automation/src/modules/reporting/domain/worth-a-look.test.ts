import { describe, expect, it } from "vitest";
import type { ReportRow, ReportTable } from "./report-table.ts";
import { reportableRows, rowWorthALook } from "./worth-a-look.ts";

function table(...rows: ReportRow[]): ReportTable {
  return {
    week: { start: "2026-11-30", end: "2026-12-06" },
    comparedWith: { start: "2026-11-23", end: "2026-11-29" },
    rows,
  };
}

function row(
  channel: ReportRow["channel"],
  metric: ReportRow["metric"],
  changePercent: number | null,
): ReportRow {
  return { channel, metric, thisWeek: 10, lastWeek: 10, changePercent };
}

describe("reportableRows", () => {
  it("keeps channel rows with a figure and a change", () => {
    const rows = [
      row("google_ads", "leads", 10),
      row("all", "leads", 10),
      row("referral", "leads", null),
      { ...row("email", "leads", 0), thisWeek: null },
    ];

    expect(reportableRows(table(...rows))).toEqual([rows[0]]);
  });
});

describe("rowWorthALook", () => {
  it("picks the channel that lost the most leads, counted in leads", () => {
    const worst = { ...row("google_ads", "leads", -38.5), thisWeek: 8, lastWeek: 13 };

    expect(
      rowWorthALook(
        table(
          { ...row("email", "leads", -50), thisWeek: 1, lastWeek: 2 },
          worst,
          { ...row("all", "leads", -40), thisWeek: 20, lastWeek: 33 },
          row("meta_ads", "cost_per_lead", 90),
        ),
      ),
    ).toBe(worst);
  });

  it("falls back to the cost per lead that rose most when no channel lost leads", () => {
    const worst = row("google_ads", "cost_per_lead", 25);

    expect(
      rowWorthALook(
        table(row("google_ads", "leads", 5), row("meta_ads", "cost_per_lead", 3), worst),
      ),
    ).toBe(worst);
  });

  it("picks nothing in a week where no leads fell and no cost per lead rose noticeably", () => {
    expect(
      rowWorthALook(
        table(
          row("google_ads", "leads", 0),
          row("meta_ads", "leads", -9.9),
          row("meta_ads", "cost_per_lead", 9.9),
          row("email", "cost_per_lead", -30),
        ),
      ),
    ).toBeUndefined();
  });
});
