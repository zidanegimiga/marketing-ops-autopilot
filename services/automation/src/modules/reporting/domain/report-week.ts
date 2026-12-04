// A date on the business's calendar, as YYYY-MM-DD. Exports use the business's
// own dates, so the report works in dates, not instants.
export type CalendarDate = string;

export interface ReportWeek {
  // Monday.
  readonly start: CalendarDate;
  // Sunday.
  readonly end: CalendarDate;
}

const dayMilliseconds = 86_400_000;

export function isCalendarDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return false;
  }
  return new Date(`${text}T00:00:00.000Z`).toISOString().startsWith(text);
}

export function addDays(date: CalendarDate, days: number): CalendarDate {
  return new Date(toUtcMidnight(date) + days * dayMilliseconds).toISOString().slice(0, 10);
}

// The week that starts on the given Monday.
export function weekStarting(monday: CalendarDate): ReportWeek {
  if (!isCalendarDate(monday) || new Date(toUtcMidnight(monday)).getUTCDay() !== 1) {
    throw new Error(`A report week starts on a Monday, not on ${monday}`);
  }
  return { start: monday, end: addDays(monday, 6) };
}

export function previousWeek(week: ReportWeek): ReportWeek {
  return weekStarting(addDays(week.start, -7));
}

// The last week that has ended by now, on the business's calendar.
export function lastFullWeek(now: Date, timeZone: string): ReportWeek {
  const today = localDate(now, timeZone);
  const daysSinceMonday = (new Date(toUtcMidnight(today)).getUTCDay() + 6) % 7;
  return weekStarting(addDays(today, -daysSinceMonday - 7));
}

export function isInWeek(date: CalendarDate, week: ReportWeek): boolean {
  return date >= week.start && date <= week.end;
}

export function localDate(instant: Date, timeZone: string): CalendarDate {
  // The en-CA locale writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

function toUtcMidnight(date: CalendarDate): number {
  return Date.parse(`${date}T00:00:00.000Z`);
}
