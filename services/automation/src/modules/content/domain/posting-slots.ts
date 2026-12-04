import { addDays, localDate } from "../../reporting/domain/report-week.ts";

// When posts on a channel go out: the local hour on the given weekdays
// (0 is Sunday), one post per slot, never sooner than the lead time.
export interface PostingSchedule {
  readonly weekdays: readonly number[];
  readonly hour: number;
  readonly minimumLeadMinutes: number;
}

export const linkedInPostingSchedule: PostingSchedule = {
  weekdays: [1, 2, 3, 4, 5],
  hour: 9,
  minimumLeadMinutes: 60,
};

// The next slots after a moment, soonest first. The caller takes the first
// one that is still free.
export function upcomingSlots(
  after: Date,
  timeZone: string,
  schedule: PostingSchedule,
  count: number,
): Date[] {
  const earliest = after.getTime() + schedule.minimumLeadMinutes * 60_000;
  const slots: Date[] = [];
  const firstDay = localDate(after, timeZone);
  for (let offset = 0; slots.length < count && offset < count * 7 + 7; offset += 1) {
    const day = addDays(firstDay, offset);
    if (!schedule.weekdays.includes(new Date(`${day}T00:00:00.000Z`).getUTCDay())) {
      continue;
    }
    const slot = atLocalHour(day, schedule.hour, timeZone);
    if (slot.getTime() >= earliest) {
      slots.push(slot);
    }
  }
  return slots;
}

// Such as "Tuesday 8 December at 09:00".
export function describeSlot(slot: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(slot);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(slot);
  return `${day} at ${time}`;
}

function atLocalHour(day: string, hour: number, timeZone: string): Date {
  const asUtc = Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00.000Z`);
  // Corrected twice, so a day when the clocks change still lands on the hour.
  const first = asUtc - offsetAt(asUtc, timeZone);
  return new Date(asUtc - offsetAt(first, timeZone));
}

// How far the zone's clock is ahead of UTC at an instant, in milliseconds.
function offsetAt(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(instant));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((candidate) => candidate.type === type)?.value);
  const local = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return local - Math.floor(instant / 1000) * 1000;
}
