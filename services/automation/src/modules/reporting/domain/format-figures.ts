import { type Channel, channelLabels } from "./measurement.ts";
import { metricDetails, type ReportMetric } from "./report-table.ts";
import type { ReportWeek } from "./report-week.ts";

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

// How a figure is written everywhere it is shown: to the model, in chat and
// in the terminal. The number check compares against these same values.
export function formatFigure(metric: ReportMetric, value: number | null): string {
  if (value === null) {
    return "none";
  }
  const number = numberFormat.format(value);
  switch (metricDetails[metric].unit) {
    case "kes":
      return `KES ${number}`;
    case "percent":
      return `${number}%`;
    case "count":
      return number;
  }
}

export function formatChange(changePercent: number | null): string {
  if (changePercent === null) {
    return "no comparison";
  }
  const sign = changePercent > 0 ? "+" : "";
  return `${sign}${numberFormat.format(changePercent)}%`;
}

const dayAndMonth = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

// "30 November to 6 December 2026"
export function describeWeek(week: ReportWeek): string {
  const date = (day: string) => new Date(`${day}T00:00:00.000Z`);
  return `${dayAndMonth.format(date(week.start))} to ${dayAndMonth.format(date(week.end))} ${week.end.slice(0, 4)}`;
}

// "Google Ads leads", or "Email opens" rather than "Email email opens".
export function describeRow(channel: Channel, metric: ReportMetric): string {
  const channelLabel = channelLabels[channel];
  const metricLabel = metricDetails[metric].label;
  return metricLabel.toLowerCase().startsWith(channelLabel.toLowerCase())
    ? metricLabel
    : `${channelLabel} ${metricLabel.toLowerCase()}`;
}
