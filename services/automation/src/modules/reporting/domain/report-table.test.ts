import { describe, expect, it } from "vitest";
import type { Measurement } from "./measurement.ts";
import { buildReportTable } from "./report-table.ts";
import { weekStarting } from "./report-week.ts";

const week = weekStarting("2026-11-30");
const comparedWith = weekStarting("2026-11-23");

function table(thisWeek: Measurement[], lastWeek: Measurement[] = []) {
  return buildReportTable({ week, comparedWith, thisWeek, lastWeek });
}

describe("buildReportTable", () => {
  it("adds up campaigns and compares with the week before", () => {
    const { rows } = table(
      [
        { channel: "google_ads", metric: "spend", value: 30_000.4 },
        { channel: "google_ads", metric: "spend", value: 15_000.2 },
        { channel: "google_ads", metric: "leads", value: 9 },
      ],
      [
        { channel: "google_ads", metric: "spend", value: 40_000 },
        { channel: "google_ads", metric: "leads", value: 8 },
      ],
    );

    expect(rows.filter((row) => row.channel === "google_ads")).toEqual([
      {
        channel: "google_ads",
        metric: "spend",
        thisWeek: 45_001,
        lastWeek: 40_000,
        changePercent: 12.5,
      },
      { channel: "google_ads", metric: "leads", thisWeek: 9, lastWeek: 8, changePercent: 12.5 },
      {
        channel: "google_ads",
        metric: "cost_per_lead",
        thisWeek: 5_000,
        lastWeek: 5_000,
        changePercent: 0,
      },
    ]);
  });

  it("totals spend, sessions and leads across channels, with the overall cost per lead", () => {
    const { rows } = table([
      { channel: "google_ads", metric: "spend", value: 45_000 },
      { channel: "meta_ads", metric: "spend", value: 25_000 },
      { channel: "google_ads", metric: "leads", value: 9 },
      { channel: "organic_search", metric: "leads", value: 5 },
      { channel: "organic_search", metric: "sessions", value: 900 },
      { channel: "google_ads", metric: "clicks", value: 400 },
    ]);

    expect(rows.filter((row) => row.channel === "all")).toEqual([
      { channel: "all", metric: "spend", thisWeek: 70_000, lastWeek: null, changePercent: null },
      { channel: "all", metric: "sessions", thisWeek: 900, lastWeek: null, changePercent: null },
      { channel: "all", metric: "leads", thisWeek: 14, lastWeek: null, changePercent: null },
      {
        channel: "all",
        metric: "cost_per_lead",
        thisWeek: 5_000,
        lastWeek: null,
        changePercent: null,
      },
    ]);
  });

  it("works out the email open rate to one decimal", () => {
    const { rows } = table([
      { channel: "email", metric: "emails_delivered", value: 1_790 },
      { channel: "email", metric: "email_opens", value: 640 },
    ]);

    expect(rows.find((row) => row.metric === "open_rate")?.thisWeek).toBe(35.8);
  });

  it("keeps a row that only last week had, and leaves out cost per lead without leads", () => {
    const { rows } = table(
      [{ channel: "meta_ads", metric: "spend", value: 20_000 }],
      [{ channel: "referral", metric: "leads", value: 2 }],
    );

    expect(rows.find((row) => row.channel === "referral")).toEqual({
      channel: "referral",
      metric: "leads",
      thisWeek: null,
      lastWeek: 2,
      changePercent: null,
    });
    expect(rows.some((row) => row.metric === "cost_per_lead")).toBe(false);
  });

  it("gives no change when last week was zero", () => {
    const { rows } = table(
      [{ channel: "referral", metric: "leads", value: 2 }],
      [{ channel: "referral", metric: "leads", value: 0 }],
    );

    expect(rows[0]?.changePercent).toBeNull();
  });
});
