import { describe, expect, it } from "vitest";
import { formatDuration, formatMinutes, formatTime, workflowLabel } from "./format.ts";

describe("format", () => {
  it.each([
    [0, "0 min"],
    [25, "25 min"],
    [60, "1 h"],
    [205, "3 h 25 min"],
  ])("writes %i minutes as %s", (minutes, text) => {
    expect(formatMinutes(minutes)).toBe(text);
  });

  it("shows times on the business's clock", () => {
    expect(formatTime("2026-12-07T05:30:00.000Z", "Africa/Nairobi")).toBe("Mon 7 Dec, 08:30");
  });

  it.each([
    ["2026-12-07T08:00:20.000Z", "20 s"],
    ["2026-12-07T08:02:00.000Z", "2 min"],
    ["2026-12-07T08:02:05.000Z", "2 min 5 s"],
    [null, ""],
  ])("measures a run that finished at %s as '%s'", (finishedAt, text) => {
    expect(formatDuration("2026-12-07T08:00:00.000Z", finishedAt)).toBe(text);
  });

  it("names known workflows and tidies unknown ones", () => {
    expect(workflowLabel("lead-follow-up")).toBe("Lead follow-up");
    expect(workflowLabel("weekly-report")).toBe("Weekly report");
  });
});
