import { describe, expect, it } from "vitest";
import { describeSlot, linkedInPostingSchedule, upcomingSlots } from "./posting-slots.ts";

const nairobi = "Africa/Nairobi";

function slotsAfter(isoTime: string, count = 3, timeZone = nairobi) {
  return upcomingSlots(new Date(isoTime), timeZone, linkedInPostingSchedule, count).map((slot) =>
    slot.toISOString(),
  );
}

describe("posting slots", () => {
  it("offers weekdays at 09:00 local time, starting the next morning", () => {
    // Friday 4 December, 18:00 in Nairobi.
    expect(slotsAfter("2026-12-04T15:00:00.000Z")).toEqual([
      "2026-12-07T06:00:00.000Z",
      "2026-12-08T06:00:00.000Z",
      "2026-12-09T06:00:00.000Z",
    ]);
  });

  it("offers the same morning only when it is at least an hour away", () => {
    // Monday 7 December at 07:30 and at 08:30 in Nairobi.
    expect(slotsAfter("2026-12-07T04:30:00.000Z", 1)).toEqual(["2026-12-07T06:00:00.000Z"]);
    expect(slotsAfter("2026-12-07T05:30:00.000Z", 1)).toEqual(["2026-12-08T06:00:00.000Z"]);
  });

  it("keeps the local hour across a change of clocks", () => {
    // London moves to summer time on Sunday 28 March 2027.
    expect(slotsAfter("2027-03-26T12:00:00.000Z", 2, "Europe/London")).toEqual([
      "2027-03-29T08:00:00.000Z",
      "2027-03-30T08:00:00.000Z",
    ]);
  });

  it("describes a slot in local time", () => {
    expect(describeSlot(new Date("2026-12-08T06:00:00.000Z"), nairobi)).toBe(
      "Tuesday 8 December at 09:00",
    );
  });
});
