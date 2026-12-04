import { describe, expect, it } from "vitest";
import { describeRow, describeWeek, formatChange, formatFigure } from "./format-figures.ts";

describe("describeRow", () => {
  it("names the channel and the metric, without saying the channel twice", () => {
    expect(describeRow("google_ads", "cost_per_lead")).toBe("Google Ads cost per lead");
    expect(describeRow("email", "email_opens")).toBe("Email opens");
  });
});

describe("formatting figures", () => {
  it.each([
    ["spend", 57_926, "KES 57,926"],
    ["sessions", 2_758, "2,758"],
    ["open_rate", 35.5, "35.5%"],
    ["leads", null, "none"],
  ] as const)("writes %s %s as %s", (metric, value, written) => {
    expect(formatFigure(metric, value)).toBe(written);
  });

  it.each([
    [12.7, "+12.7%"],
    [-30.6, "-30.6%"],
    [0, "0%"],
    [null, "no comparison"],
  ])("writes a change of %s as %s", (change, written) => {
    expect(formatChange(change)).toBe(written);
  });

  it("writes a week in words", () => {
    expect(describeWeek({ start: "2026-11-30", end: "2026-12-06" })).toBe(
      "30 November to 6 December 2026",
    );
  });
});
