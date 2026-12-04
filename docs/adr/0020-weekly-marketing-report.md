# 0020. Weekly marketing report

Date: 2026-12-04
Status: Proposed

## Context

Every Monday someone at Halden pulls numbers from GA4, Google Ads, Meta Ads, HubSpot and Brevo into one table, works out what changed, and writes a few lines for the owner. It takes most of a morning, and the written part is where mistakes creep in: a number copied from the wrong week, or a percentage worked out by hand.

The live APIs need accounts and approvals the demo does not have (Google Ads needs a developer token, Meta needs an app review). Every platform can export a CSV, and the plan starts from exports shaped like the real ones.

## Decision

### Shape of the work

The report is a workflow like lead follow-up, recorded in the run log, built in three parts:

1. Sources and the report table (this decision's first slice).
2. Storing the table, the written summary with its checks, the Slack post, and the Monday schedule in n8n (decision 0021).
3. A Google Sheet mirror of the table and a Looker Studio dashboard on top of it.

### The week

- A report covers Monday to Sunday in `TIME_ZONE`, as calendar dates, since every export is in the business's own dates. Run on a Monday, it covers the week that just ended, compared with the week before.

### Sources

- A `MarketingSource` port: given a week, it answers measurements, each a channel, a metric and a value. One adapter per platform, each a strategy picked from a registry, so a live API adapter can replace an export adapter one platform at a time.
- The first adapters read exports from a folder per week, `<exports folder>/<Monday's date>/`, with one file per platform:

| File | Platform export | Gives |
| --- | --- | --- |
| `ga4-traffic-acquisition.csv` | GA4 Traffic acquisition report | Sessions and key events by channel group |
| `google-ads-campaigns.csv` | Google Ads campaign report | Spend, impressions, clicks |
| `meta-ads-campaigns.csv` | Meta Ads Manager campaign export | Spend, impressions, link clicks |
| `hubspot-contacts.csv` | HubSpot contacts export | Leads by original traffic source |
| `brevo-campaigns.csv` | Brevo email campaign export | Emails delivered, opens, clicks |

- Each adapter checks that its export covers the report's week (from the export's own date range or dates) and refuses one that does not. A missing export, an export for another week or an unreadable number fails the step for good, naming the file and the row, so the fix is to drop in the right file and resend.
- Channels are the business's own: Google Ads, Meta Ads, organic search, organic social, email, direct, referral and other. Each platform's labels map onto them (GA4's "Paid Search" is Google Ads, since the business runs no other search ads).

### The report table

- One row per channel and metric: this week, last week and the change in percent. Cost per lead and email open rate are worked out from the measurements, and an "All channels" row totals spend, sessions and leads. Its cost per lead is ad spend over every lead, organic ones included, which is the figure the owner asks about.
- Shillings and counts are whole numbers and rates keep one decimal, rounded once when the table is built, so every later use shows the same figure.
- The table is plain data. The written summary, the Slack message, the sheet and the dashboard are all built from it, so they cannot disagree.

### Libraries

| Library | Use | Why |
| --- | --- | --- |
| `csv-parse` | Reading the exports | Exports quote numbers with thousands separators and add title lines before the header. A tested parser handles quoting and line endings; the adapters only find the header and read columns. It has no dependencies. |

## Consequences

- The report runs with no accounts, from the exports in `fixtures/marketing-exports/`.
- Someone still downloads five exports a week until live adapters replace them. That takes minutes; writing the report was the hours.
- A platform that renames an export column breaks its adapter with a clear message, the same failure-and-resend path as the HubSpot field change.
