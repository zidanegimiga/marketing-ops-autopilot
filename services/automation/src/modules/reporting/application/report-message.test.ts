import { describe, expect, it } from "vitest";
import type { SummaryOutcome } from "../domain/report-summary.ts";
import type { ReportTable } from "../domain/report-table.ts";
import { buildReportMessage } from "./report-message.ts";

const table: ReportTable = {
  week: { start: "2026-11-30", end: "2026-12-06" },
  comparedWith: { start: "2026-11-23", end: "2026-11-29" },
  rows: [
    {
      channel: "google_ads",
      metric: "spend",
      thisWeek: 57_926,
      lastWeek: 51_403,
      changePercent: 12.7,
    },
    { channel: "google_ads", metric: "leads", thisWeek: 13, lastWeek: 8, changePercent: 62.5 },
    {
      channel: "google_ads",
      metric: "cost_per_lead",
      thisWeek: 4_456,
      lastWeek: 6_425,
      changePercent: -30.6,
    },
    {
      channel: "organic_search",
      metric: "sessions",
      thisWeek: 1_131,
      lastWeek: 1_023,
      changePercent: 10.6,
    },
    { channel: "organic_search", metric: "leads", thisWeek: 10, lastWeek: 9, changePercent: 11.1 },
    { channel: "all", metric: "spend", thisWeek: 57_926, lastWeek: 51_403, changePercent: 12.7 },
    { channel: "all", metric: "sessions", thisWeek: 1_131, lastWeek: 1_023, changePercent: 10.6 },
    { channel: "all", metric: "leads", thisWeek: 23, lastWeek: 17, changePercent: 35.3 },
    {
      channel: "all",
      metric: "cost_per_lead",
      thisWeek: 2_518,
      lastWeek: 3_024,
      changePercent: -16.7,
    },
  ],
};

const written: SummaryOutcome = {
  status: "written",
  summary: {
    headlineNote: "Storm searches picked up.",
    highlights: [
      { channel: "google_ads", metric: "leads", note: "The storm repair campaign is working." },
      { channel: "organic_search", metric: "sessions", note: "" },
    ],
    watch: { channel: "google_ads", metric: "spend", note: "Spend is rising with it." },
  },
  model: "scripted-model",
  attempts: 1,
  dropped: [],
};

describe("buildReportMessage", () => {
  it("leads with the week's main figures and the written summary", () => {
    const message = buildReportMessage(table, written);

    expect(message.headline).toBe("Weekly marketing report, 30 November to 6 December 2026");
    expect(message.summary).toBe("Leads: 23, up 35.3% on last week. Storm searches picked up.");
    expect(message.fields).toEqual([
      { label: "Leads", value: "23 (+35.3%)" },
      { label: "Cost per lead", value: "KES 2,518 (-16.7%)" },
      { label: "Ad spend", value: "KES 57,926 (+12.7%)" },
      { label: "Website sessions", value: "1,131 (+10.6%)" },
    ]);
    expect(message.sections.slice(0, 3)).toEqual([
      { text: "Leads: 23, up 35.3% on last week. Storm searches picked up." },
      {
        title: "Highlights",
        text: [
          "- Google Ads leads: 13, up 62.5% on last week. The storm repair campaign is working.",
          "- Organic search website sessions: 1,131, up 10.6% on last week.",
        ].join("\n"),
      },
      {
        title: "Worth a look",
        text: "Google Ads spend: KES 57,926, up 12.7% on last week. Spend is rising with it.",
      },
    ]);
  });

  it("ends with leads and spend by channel in a fixed-width table", () => {
    const message = buildReportMessage(table, written);

    expect(message.sections.at(-1)).toEqual({
      title: "By channel",
      preformatted: true,
      text: [
        "Channel         Leads  Change       Spend   Per lead",
        "Google Ads         13  +62.5%  KES 57,926  KES 4,456",
        "Organic search     10  +11.1%",
      ].join("\n"),
    });
  });

  it("says why the summary was left out and still posts every figure", () => {
    const message = buildReportMessage(table, {
      status: "withheld",
      problems: ["highlight 1 picks Meta Ads leads, which has no figures"],
      model: "scripted-model",
      attempts: 2,
    });

    expect(message.summary).toBe("Weekly marketing report: 23 leads");
    expect(message.sections[0]).toEqual({
      title: "Summary left out",
      text: "The written summary did not pass its checks against the table, so only the figures are posted. They are complete.",
    });
    expect(message.sections).toHaveLength(2);
    expect(message.fields).toHaveLength(4);
  });
});
