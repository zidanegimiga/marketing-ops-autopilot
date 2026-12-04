const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dayMilliseconds = 86_400_000;

// Midnight at the start of Monday in the given time zone, as an instant. The
// week follows the business's clock, not the server's.
export function startOfWeek(now: Date, timeZone: string): Date {
  const local = wallClock(now, timeZone);
  const daysSinceMonday = weekdays.indexOf(local.weekday);
  const mondayWall =
    Date.UTC(local.year, local.month - 1, local.day) - daysSinceMonday * dayMilliseconds;
  // The offset at Monday midnight can differ from now's where clocks change.
  const guess = new Date(mondayWall - offsetAt(now, timeZone));
  return new Date(mondayWall - offsetAt(guess, timeZone));
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

interface WallClock {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly weekday: string;
}

function wallClock(instant: Date, timeZone: string): WallClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    weekday: "short",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";
  return {
    year: Number(part("year")),
    month: Number(part("month")),
    day: Number(part("day")),
    hour: Number(part("hour")),
    minute: Number(part("minute")),
    second: Number(part("second")),
    weekday: part("weekday"),
  };
}

// How far the zone's wall clock is ahead of UTC at that instant.
function offsetAt(instant: Date, timeZone: string): number {
  const local = wallClock(instant, timeZone);
  const asUtc = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}
