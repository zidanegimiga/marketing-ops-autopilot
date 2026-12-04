import { describe, expect, it } from "vitest";
import {
  addDays,
  isCalendarDate,
  isInWeek,
  lastFullWeek,
  previousWeek,
  weekStarting,
} from "./report-week.ts";

describe("report weeks", () => {
  it("runs from Monday to Sunday", () => {
    expect(weekStarting("2026-11-23")).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(previousWeek(weekStarting("2026-11-30"))).toEqual({
      start: "2026-11-23",
      end: "2026-11-29",
    });
  });

  it.each(["2026-11-24", "2026-02-30", "23/11/2026"])(
    "refuses %s as the start of a week",
    (date) => {
      expect(() => weekStarting(date)).toThrow();
    },
  );

  it.each([
    [
      "on a Monday morning in Nairobi, while it is still Sunday in UTC",
      "2026-12-06T22:30:00.000Z",
      "2026-11-30",
    ],
    ["on a Sunday evening", "2026-12-06T18:00:00.000Z", "2026-11-23"],
    ["mid-week", "2026-12-03T09:00:00.000Z", "2026-11-23"],
  ])("picks the week that has ended %s", (_case, now, start) => {
    expect(lastFullWeek(new Date(now), "Africa/Nairobi").start).toBe(start);
  });

  it("adds days across month ends and tells whether a date falls in a week", () => {
    expect(addDays("2026-11-30", 6)).toBe("2026-12-06");
    expect(isInWeek("2026-11-29", weekStarting("2026-11-23"))).toBe(true);
    expect(isInWeek("2026-11-30", weekStarting("2026-11-23"))).toBe(false);
    expect(isCalendarDate("2026-12-31")).toBe(true);
  });
});
