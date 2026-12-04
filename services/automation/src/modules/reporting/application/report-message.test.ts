import { describe, expect, it } from "vitest";
import { buildFeedbackThemes, type FeedbackThemes } from "../domain/feedback-themes.ts";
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

const noFeedback = buildFeedbackThemes({ thisWeek: [], lastWeek: [] });

const negative = (topic: string, minutesToFirstResponse: number | null, urgent = false) => ({
  sentiment: "negative" as const,
  topic,
  urgent,
  minutesToFirstResponse,
});

const feedback: FeedbackThemes = buildFeedbackThemes({
  thisWeek: [
    negative("Leak after work", 136, true),
    negative("Leak after work", 40),
    negative("Delay", null),
    { sentiment: "positive", topic: "Praise", urgent: false, minutesToFirstResponse: null },
  ],
  lastWeek: [negative("Delay", 300), negative("Delay", 500)],
});

describe("buildReportMessage", () => {
  it("leads with the week's main figures and the written summary", () => {
    const message = buildReportMessage(table, written, noFeedback);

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

  it("shows leads and spend by channel in a fixed-width table", () => {
    const message = buildReportMessage(table, written, noFeedback);

    expect(message.sections.find(({ title }) => title === "By channel")).toEqual({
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
    const message = buildReportMessage(
      table,
      {
        status: "withheld",
        problems: ["highlight 1 picks Meta Ads leads, which has no figures"],
        model: "scripted-model",
        attempts: 2,
      },
      noFeedback,
    );

    expect(message.summary).toBe("Weekly marketing report: 23 leads");
    expect(message.sections[0]).toEqual({
      title: "Summary left out",
      text: "The written summary did not pass its checks against the table, so only the figures are posted. They are complete.",
    });
    expect(message.sections).toHaveLength(3);
    expect(message.fields).toHaveLength(4);
  });

  it("ends with the feedback, its themes and how long negative items waited", () => {
    const message = buildReportMessage(table, written, feedback);

    expect(message.sections.slice(-2)).toEqual([
      {
        title: "Customer feedback",
        text: [
          "4 reviews and support emails, 3 negative, 1 urgent. Last week: 2, 2 negative.",
          "First response to negative items: 1 hour 28 minutes at the median, 2 of 3 answered. Last week: 6 hours 40 minutes.",
        ].join("\n"),
      },
      {
        title: "Feedback themes",
        preformatted: true,
        text: [
          "Topic            This week  Last week  Negative",
          "Leak after work          2          0         2",
          "Delay                    1          2         1",
          "Praise                   1          0         0",
        ].join("\n"),
      },
    ]);
  });

  it.each([
    [
      "nothing came in either week",
      { thisWeek: [], lastWeek: [] },
      "No reviews or support emails this week or last.",
    ],
    [
      "no item was negative",
      {
        thisWeek: [
          {
            sentiment: "neutral" as const,
            topic: "Pricing",
            urgent: false,
            minutesToFirstResponse: null,
          },
        ],
        lastWeek: [],
      },
      "1 review or support email, 0 negative. Last week: 0, 0 negative.\nNo negative items this week.",
    ],
    [
      "no negative item has been answered",
      { thisWeek: [negative("Delay", null), negative("Delay", null)], lastWeek: [] },
      "2 reviews and support emails, 2 negative. Last week: 0, 0 negative.\nNone of the 2 negative items has been answered yet.",
    ],
  ])("says so when %s", (_case, items, text) => {
    const message = buildReportMessage(table, written, buildFeedbackThemes(items));

    expect(message.sections.find(({ title }) => title === "Customer feedback")?.text).toBe(text);
  });
});
