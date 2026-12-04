import { describe, expect, it } from "vitest";
import { isValidTimeZone, startOfWeek } from "./week.ts";

describe("startOfWeek", () => {
  it("starts on Monday at midnight Nairobi time, three hours before midnight UTC", () => {
    // Thursday 10 December 2026, 14:00 in Nairobi.
    expect(startOfWeek(new Date("2026-12-10T11:00:00.000Z"), "Africa/Nairobi")).toEqual(
      new Date("2026-12-06T21:00:00.000Z"),
    );
  });

  it("counts Monday itself as the first day", () => {
    expect(startOfWeek(new Date("2026-12-06T21:00:00.000Z"), "Africa/Nairobi")).toEqual(
      new Date("2026-12-06T21:00:00.000Z"),
    );
  });

  it("puts late Sunday in the week that is ending", () => {
    // Sunday 13 December, 23:59 in Nairobi, already Monday nowhere near.
    expect(startOfWeek(new Date("2026-12-13T20:59:00.000Z"), "Africa/Nairobi")).toEqual(
      new Date("2026-12-06T21:00:00.000Z"),
    );
  });

  it("follows the zone, not the UTC date, near midnight", () => {
    // Sunday 22:30 UTC is already Monday 01:30 in Nairobi.
    expect(startOfWeek(new Date("2026-12-13T22:30:00.000Z"), "Africa/Nairobi")).toEqual(
      new Date("2026-12-13T21:00:00.000Z"),
    );
  });

  it("uses the offset in force at Monday midnight where clocks change", () => {
    // Wednesday 1 April 2026 in London (summer time); the week began on
    // Monday 30 March, already in summer time, at 23:00 UTC on Sunday.
    expect(startOfWeek(new Date("2026-04-01T12:00:00.000Z"), "Europe/London")).toEqual(
      new Date("2026-03-29T23:00:00.000Z"),
    );
  });
});

describe("startOfWeek across a clock change", () => {
  it("uses winter time for a Monday before the change seen from after it", () => {
    // Sunday 29 March 2026, 12:00 in London, after clocks went forward that
    // morning; the week began on Monday 23 March at midnight GMT.
    expect(startOfWeek(new Date("2026-03-29T11:00:00.000Z"), "Europe/London")).toEqual(
      new Date("2026-03-23T00:00:00.000Z"),
    );
  });
});

describe("isValidTimeZone", () => {
  it("accepts IANA zone names and refuses others", () => {
    expect(isValidTimeZone("Africa/Nairobi")).toBe(true);
    expect(isValidTimeZone("Nairobi")).toBe(false);
  });
});
