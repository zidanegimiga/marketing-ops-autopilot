import { type Channel, channels, type MeasuredMetric, type Measurement } from "./measurement.ts";
import type { ReportWeek } from "./report-week.ts";

// Worked out from the measured metrics.
export const derivedMetrics = ["cost_per_lead", "open_rate"] as const;

export type ReportMetric = MeasuredMetric | (typeof derivedMetrics)[number];

export type MetricUnit = "kes" | "count" | "percent";

export const metricDetails: Readonly<Record<ReportMetric, { label: string; unit: MetricUnit }>> = {
  spend: { label: "Spend", unit: "kes" },
  impressions: { label: "Impressions", unit: "count" },
  clicks: { label: "Clicks", unit: "count" },
  sessions: { label: "Website sessions", unit: "count" },
  key_events: { label: "Website enquiries", unit: "count" },
  leads: { label: "Leads", unit: "count" },
  cost_per_lead: { label: "Cost per lead", unit: "kes" },
  emails_delivered: { label: "Emails delivered", unit: "count" },
  email_opens: { label: "Email opens", unit: "count" },
  email_clicks: { label: "Email clicks", unit: "count" },
  open_rate: { label: "Open rate", unit: "percent" },
};

const metricOrder: readonly ReportMetric[] = [
  "spend",
  "impressions",
  "clicks",
  "sessions",
  "key_events",
  "leads",
  "cost_per_lead",
  "emails_delivered",
  "email_opens",
  "email_clicks",
  "open_rate",
];

// Totalled across channels in the "all" rows.
const totalledMetrics: readonly MeasuredMetric[] = ["spend", "sessions", "leads"];

export type ReportChannel = Channel | "all";

export interface ReportRow {
  readonly channel: ReportChannel;
  readonly metric: ReportMetric;
  readonly thisWeek: number | null;
  readonly lastWeek: number | null;
  // Rounded to one decimal; null when there is nothing to compare with.
  readonly changePercent: number | null;
}

export interface ReportTable {
  readonly week: ReportWeek;
  readonly comparedWith: ReportWeek;
  readonly rows: readonly ReportRow[];
}

export interface ReportInput {
  readonly week: ReportWeek;
  readonly comparedWith: ReportWeek;
  readonly thisWeek: readonly Measurement[];
  readonly lastWeek: readonly Measurement[];
}

type Totals = Map<ReportChannel, Map<ReportMetric, number>>;

// The one table everything else is built from: the written summary, the chat
// message, the sheet and the dashboard.
export function buildReportTable(input: ReportInput): ReportTable {
  const current = totalsOf(input.thisWeek);
  const previous = totalsOf(input.lastWeek);
  const rows: ReportRow[] = [];
  for (const channel of [...channels, "all"] as const) {
    for (const metric of metricOrder) {
      const thisWeek = current.get(channel)?.get(metric) ?? null;
      const lastWeek = previous.get(channel)?.get(metric) ?? null;
      if (thisWeek !== null || lastWeek !== null) {
        rows.push({
          channel,
          metric,
          thisWeek,
          lastWeek,
          changePercent: change(thisWeek, lastWeek),
        });
      }
    }
  }
  return { week: input.week, comparedWith: input.comparedWith, rows };
}

function totalsOf(measurements: readonly Measurement[]): Totals {
  const totals: Totals = new Map();
  const add = (channel: ReportChannel, metric: ReportMetric, value: number) => {
    const byMetric = totals.get(channel) ?? new Map<ReportMetric, number>();
    byMetric.set(metric, (byMetric.get(metric) ?? 0) + value);
    totals.set(channel, byMetric);
  };
  for (const { channel, metric, value } of measurements) {
    add(channel, metric, value);
    if (totalledMetrics.includes(metric)) {
      add("all", metric, value);
    }
  }
  for (const byMetric of totals.values()) {
    addDerived(byMetric);
    for (const [metric, value] of byMetric) {
      byMetric.set(metric, roundFor(metric, value));
    }
  }
  return totals;
}

function addDerived(byMetric: Map<ReportMetric, number>): void {
  const spend = byMetric.get("spend");
  const leads = byMetric.get("leads");
  if (spend !== undefined && leads !== undefined && leads > 0) {
    byMetric.set("cost_per_lead", spend / leads);
  }
  const delivered = byMetric.get("emails_delivered");
  const opens = byMetric.get("email_opens");
  if (delivered !== undefined && opens !== undefined && delivered > 0) {
    byMetric.set("open_rate", (opens / delivered) * 100);
  }
}

// Shillings and counts are whole; rates keep one decimal.
function roundFor(metric: ReportMetric, value: number): number {
  return metricDetails[metric].unit === "percent" ? roundToTenth(value) : Math.round(value);
}

function change(thisWeek: number | null, lastWeek: number | null): number | null {
  if (thisWeek === null || lastWeek === null || lastWeek === 0) {
    return null;
  }
  return roundToTenth(((thisWeek - lastWeek) / lastWeek) * 100);
}

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}
