import { describe, expect, it } from "vitest";
import { sampleTable } from "../testing/report-repository-contract.ts";
import type { ReportSummary } from "./report-summary.ts";
import { checkSummary, withoutProblems } from "./summary-check.ts";

const good: ReportSummary = {
  headlineNote: "Storm searches drove the rise.",
  highlights: [
    { channel: "google_ads", metric: "spend", note: "More was spent on storm repair ads." },
    { channel: "email", metric: "open_rate", note: "Opens held steady." },
  ],
  watch: null,
};

const allLeads = {
  channel: "all",
  metric: "leads",
  thisWeek: 37,
  lastWeek: 28,
  changePercent: 32.1,
} as const;

describe("checkSummary", () => {
  it("accepts notes without digits that pick rows with a change", () => {
    expect(checkSummary(good, sampleTable)).toEqual([]);
  });

  it("names notes with digits and picks of rows that cannot be reported", () => {
    const problems = checkSummary(
      {
        headlineNote: "Leads rose about 30%.",
        highlights: [
          { channel: "google_ads", metric: "spend", note: "More went on storm ads." },
          { channel: "email", metric: "cost_per_lead", note: "Email leads were cheap." },
          { channel: "referral", metric: "leads", note: "Referrals brought one more." },
        ],
        watch: { channel: "google_ads", metric: "spend", note: "Spend is up 12.7%." },
      },
      sampleTable,
    );

    expect(problems.map(({ where, kind }) => `${where}: ${kind}`)).toEqual([
      "headline: digits",
      "highlight 2: no_such_row",
      "highlight 3: no_such_row",
      "watch: digits",
    ]);
    expect(problems[1]?.message).toBe(
      "highlight 2 picks Email cost per lead, which has no figures this week and last week in the table",
    );
  });

  it("names a note that says the figure went the other way", () => {
    const problems = checkSummary(
      {
        headlineNote: "Fewer storms, so demand dropped.",
        highlights: [
          { channel: "google_ads", metric: "spend", note: "Spend fell back." },
          { channel: "email", metric: "open_rate", note: "Opens slipped as the list grew." },
        ],
        watch: { channel: "email", metric: "open_rate", note: "Opens rose." },
      },
      { ...sampleTable, rows: [...sampleTable.rows, allLeads] },
    );

    expect(problems.map(({ where, kind }) => `${where}: ${kind}`)).toEqual([
      "headline: direction",
      "highlight 1: direction",
      "watch: direction",
    ]);
    expect(problems[1]?.message).toBe(
      "the highlight 1 note does not match the table: Google Ads spend rose this week",
    );
  });
});

describe("withoutProblems", () => {
  it("empties notes the table contradicts", () => {
    expect(
      withoutProblems(
        { ...good, highlights: [{ channel: "google_ads", metric: "spend", note: "Spend fell." }] },
        sampleTable,
      ).highlights,
    ).toEqual([{ channel: "google_ads", metric: "spend", note: "" }]);
  });

  it("empties notes with digits and leaves out picks without a row", () => {
    expect(
      withoutProblems(
        {
          headlineNote: "Up 30%.",
          highlights: [
            { channel: "google_ads", metric: "spend", note: "Up 12.7%." },
            { channel: "referral", metric: "leads", note: "One more." },
          ],
          watch: { channel: "email", metric: "open_rate", note: "Opens eased." },
        },
        sampleTable,
      ),
    ).toEqual({
      headlineNote: "",
      highlights: [{ channel: "google_ads", metric: "spend", note: "" }],
      watch: { channel: "email", metric: "open_rate", note: "Opens eased." },
    });
  });
});
