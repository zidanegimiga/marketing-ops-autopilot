# Marketing exports

Invented exports for three weeks of Halden's marketing, one folder per week named by its Monday. Each file copies the column layout of the platform's own CSV export; every figure, campaign and contact is made up. Storm season builds over the three weeks, so search traffic, Google Ads spend and leads rise.

| File | Platform export |
| --- | --- |
| `ga4-traffic-acquisition.csv` | GA4 Reports, Acquisition, Traffic acquisition, shared as CSV |
| `google-ads-campaigns.csv` | Google Ads Campaigns report, downloaded as CSV |
| `meta-ads-campaigns.csv` | Meta Ads Manager campaigns, exported as CSV |
| `hubspot-contacts.csv` | HubSpot contacts created in the week, exported |
| `brevo-campaigns.csv` | Brevo email campaigns with statistics, exported for the last 30 days |

The weekly report reads `<folder>/<Monday>/<file>` for the week it covers and the week before. Every export must cover its own week: an export for other dates is refused with the dates it found.
