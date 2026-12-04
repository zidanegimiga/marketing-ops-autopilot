import { describe, expect, it } from "vitest";
import { weekStarting } from "../../domain/report-week.ts";
import { brevoCampaigns } from "./brevo-export.ts";
import { ga4TrafficAcquisition } from "./ga4-export.ts";
import { googleAdsCampaigns } from "./google-ads-export.ts";
import { hubspotContacts } from "./hubspot-export.ts";
import { metaAdsCampaigns } from "./meta-ads-export.ts";

const week = weekStarting("2026-11-23");

const lines = (...rows: string[]) => `${rows.join("\n")}\n`;

describe("GA4 traffic acquisition export", () => {
  const ga4 = (start: string, end: string, ...rows: string[]) =>
    lines(
      "# Traffic acquisition: Session primary channel group (Default Channel Group)",
      `# Start date: ${start}`,
      `# End date: ${end}`,
      "Session primary channel group (Default Channel Group),Sessions,Engaged sessions,Key events",
      ...rows,
    );

  it("maps channel groups onto the business's channels", () => {
    const measurements = ga4TrafficAcquisition.read(
      ga4("20261123", "20261129", "Paid Search,532,336,15", "Unassigned,12,6,0"),
      week,
    );

    expect(measurements).toEqual([
      { channel: "google_ads", metric: "sessions", value: 532 },
      { channel: "google_ads", metric: "key_events", value: 15 },
      { channel: "other", metric: "sessions", value: 12 },
      { channel: "other", metric: "key_events", value: 0 },
    ]);
  });

  it("refuses an export for other dates", () => {
    expect(() =>
      ga4TrafficAcquisition.read(ga4("20261116", "20261122", "Direct,10,5,0"), week),
    ).toThrow("it covers 2026-11-16 to 2026-11-22, not the week of 2026-11-23 to 2026-11-29");
  });
});

describe("Google Ads campaign export", () => {
  const header = "Campaign,Campaign status,Currency code,Impr.,Clicks,Cost";

  it("adds each campaign and leaves out the total rows", () => {
    const measurements = googleAdsCampaigns.read(
      lines(
        "Campaign performance",
        '"November 23, 2026 - November 29, 2026"',
        header,
        'Storm damage repairs,Enabled,KES,"16,469",834,"33,272.79"',
        'Total: Account,,KES,"16,469",834,"33,272.79"',
      ),
      week,
    );

    expect(measurements).toEqual([
      { channel: "google_ads", metric: "spend", value: 33_272.79 },
      { channel: "google_ads", metric: "impressions", value: 16_469 },
      { channel: "google_ads", metric: "clicks", value: 834 },
    ]);
  });

  it("refuses costs in another currency and a report for other dates", () => {
    expect(() =>
      googleAdsCampaigns.read(
        lines('"November 23, 2026 - November 29, 2026"', header, "Storm,Enabled,USD,10,1,5.00"),
        week,
      ),
    ).toThrow("line 3: costs are in USD, not KES");
    expect(() =>
      googleAdsCampaigns.read(lines('"November 1, 2026 - November 30, 2026"', header), week),
    ).toThrow("it covers 2026-11-01 to 2026-11-30");
  });
});

describe("Meta Ads campaign export", () => {
  const header =
    "Reporting starts,Reporting ends,Campaign name,Results,Impressions,Amount spent (KES),Link clicks";

  it("reads spend, impressions and link clicks, skipping the summary row", () => {
    const measurements = metaAdsCampaigns.read(
      lines(
        header,
        "2026-11-23,2026-11-29,,52,119327,30981.85,1509",
        "2026-11-23,2026-11-29,Gutter season,17,34424,9784.05,388",
      ),
      week,
    );

    expect(measurements).toEqual([
      { channel: "meta_ads", metric: "spend", value: 9784.05 },
      { channel: "meta_ads", metric: "impressions", value: 34_424 },
      { channel: "meta_ads", metric: "clicks", value: 388 },
    ]);
  });

  it("refuses an account that reports in another currency", () => {
    expect(() =>
      metaAdsCampaigns.read(
        lines(header.replace("(KES)", "(USD)"), "2026-11-23,2026-11-29,Gutters,1,10,5,1"),
        week,
      ),
    ).toThrow("Amount spent (KES)");
  });
});

describe("HubSpot contacts export", () => {
  const header = "Record ID,First Name,Create Date,Original Traffic Source,Lifecycle Stage";

  it("counts the contacts created in the week as leads by where they came from", () => {
    const measurements = hubspotContacts.read(
      lines(
        header,
        "42139,Wairimu,2026-11-22 23:50,Paid Search,Lead",
        "42149,Kiprono,2026-11-23 07:12,Paid Search,Lead",
        "42180,Wanjiru,2026-11-29 21:05,Offline Sources,Lead",
      ),
      week,
    );

    expect(measurements).toEqual([
      { channel: "google_ads", metric: "leads", value: 1 },
      { channel: "other", metric: "leads", value: 1 },
    ]);
  });

  it("refuses an export with no contacts in the week, or with dates it cannot read", () => {
    expect(() =>
      hubspotContacts.read(lines(header, "1,Moraa,2026-11-16 09:00,Direct Traffic,Lead"), week),
    ).toThrow("no contacts created between 2026-11-23 and 2026-11-29");
    expect(() =>
      hubspotContacts.read(lines(header, "1,Moraa,24/11/2026 09:00,Direct Traffic,Lead"), week),
    ).toThrow('line 2: "Create Date" is "24/11/2026 09:00"');
  });
});

describe("Brevo campaigns export", () => {
  const header = "Campaign name,Sent date,Recipients,Delivered,Unique opens,Unique clicks";

  it("counts only campaigns sent in the week", () => {
    const measurements = brevoCampaigns.read(
      lines(
        header,
        "Storm checklist,2026-11-18 08:00,1768,1758,583,54",
        "Gutter cleaning slots,2026-11-26 07:30,1781,1763,635,94",
      ),
      week,
    );

    expect(measurements).toEqual([
      { channel: "email", metric: "emails_delivered", value: 1763 },
      { channel: "email", metric: "email_opens", value: 635 },
      { channel: "email", metric: "email_clicks", value: 94 },
    ]);
  });

  it("answers nothing for a week without a campaign", () => {
    expect(brevoCampaigns.read(lines(header), week)).toEqual([]);
  });
});
