// The business's own marketing channels. Every platform's labels map onto these.
export const channels = [
  "google_ads",
  "meta_ads",
  "organic_search",
  "organic_social",
  "email",
  "direct",
  "referral",
  "other",
] as const;

export type Channel = (typeof channels)[number];

export const channelLabels: Readonly<Record<Channel, string>> = {
  google_ads: "Google Ads",
  meta_ads: "Meta Ads",
  organic_search: "Organic search",
  organic_social: "Organic social",
  email: "Email",
  direct: "Direct",
  referral: "Referral",
  other: "Other",
};

// What the platforms report.
export const measuredMetrics = [
  "spend",
  "impressions",
  "clicks",
  "sessions",
  "key_events",
  "leads",
  "emails_delivered",
  "email_opens",
  "email_clicks",
] as const;

export type MeasuredMetric = (typeof measuredMetrics)[number];

// One number from one platform: this many of a metric for a channel in the
// week asked for. A platform may answer several for the same channel and
// metric, one per campaign, and the report adds them up.
export interface Measurement {
  readonly channel: Channel;
  readonly metric: MeasuredMetric;
  readonly value: number;
}
