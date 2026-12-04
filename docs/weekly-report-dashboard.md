# Weekly report dashboard

The weekly report copies its rows to a Google Sheet, and a Looker Studio dashboard reads the sheet. The service never talks to Looker Studio. Setting it up takes about twenty minutes, once.

## 1. A service account for the sheet

In the Google Cloud console, with the Google account that will own the spreadsheet:

1. Create a project, for example `halden-reports`.
2. Under APIs and services, enable the **Google Sheets API**.
3. Under IAM and admin, Service accounts, create a service account, for example `report-sheet`. It needs no roles on the project.
4. Open it, go to Keys, and add a JSON key. Google downloads it once.
5. Move the key out of Downloads to a folder outside this repository, for example `~/.config/halden/report-sheet.json`, readable only by you (`chmod 600`).

The key lets anyone holding it edit whatever is shared with the service account, and nothing else. If it leaks, delete it under Keys and create another.

## 2. The spreadsheet

1. Create a blank Google Sheet, for example "Halden weekly report".
2. Share it with the service account's email (it ends in `iam.gserviceaccount.com`, and is in the key file as `client_email`) as an **Editor**. Untick "Notify people".
3. Copy the id from the address: `https://docs.google.com/spreadsheets/d/<id>/edit`.

In `.env`:

```bash
REPORT_SHEET=google_sheets
GOOGLE_SERVICE_ACCOUNT_KEY_FILE=/Users/you/.config/halden/report-sheet.json
GOOGLE_SHEETS_SPREADSHEET_ID=<id>
```

Restart the service and report a week (see the weekly report section of [local-setup.md](local-setup.md)). The run's `update-sheet` step adds a `Report rows` tab and fills it. The sample exports cover three weeks, so two can be reported (each compares with the week before). Report both, so the trend charts have two points:

```bash
for week in 2026-11-23 2026-11-30; do
  echo "{\"week\": \"$week\"}" > /tmp/week.json
  pnpm send-webhook weekly-report /tmp/week.json
done
```

If the step fails, its error says what to fix: a key Google refuses, a spreadsheet not shared with the service account, or a wrong id. Fix it and resend the run from the console.

## 3. The dashboard

```bash
pnpm report:dashboard-link
```

prints an address. Open it signed in to the same Google account. Looker Studio creates a report connected to the `Report rows` tab and opens it for editing. Delete anything it put on the first page.

### The data source

Resource, Manage added data sources, Edit:

- `Week start` and `Week end`: type Date (Year Month Day).
- `This week`, `Last week`, `Change percent`, `Weeks ago`: type Number. Aggregation Sum is fine: every filter below narrows to one row per chart cell.

Add these filters (Resource, Manage filters):

| Filter | Condition |
| --- | --- |
| Latest week | Include: Weeks ago Equal to 0 |
| Last quarter | Include: Weeks ago Less than 13 |
| Whole business | Include: Channel id Equal to all |
| One channel | Exclude: Channel id Equal to all |
| Leads | Include: Metric id Equal to leads |
| Cost per lead | Include: Metric id Equal to cost_per_lead |

### Page 1, "Last week"

- **Headline table.** Table chart. Dimension `Metric`. Metrics `This week`, `Last week`, `Change percent`. Filters: Latest week, Whole business, plus a filter on Metric id In leads, cost_per_lead, spend, sessions. Leave `Change percent` uncoloured: a rise is good for leads and bad for cost per lead, so one colour rule would mislead.
- **By channel.** Pivot table. Row dimension `Channel`. Column dimension `Metric`. Metric `This week`. Filters: Latest week, One channel, and Metric id In leads, spend, cost_per_lead.
- A text box with the week: a scorecard of `Week start` (aggregation Max) with the filter Latest week does it.

### Page 2, "Trends"

- **Leads by channel.** Time series. Dimension `Week start`, breakdown dimension `Channel`, metric `This week`. Filters: Last quarter, One channel, Leads.
- **Cost per lead, paid channels.** Time series. Dimension `Week start`, breakdown `Channel`, metric `This week`. Filters: Last quarter, Cost per lead, and Channel id In google_ads, meta_ads.
- **Total leads.** Time series. Dimension `Week start`, metric `This week`. Filters: Last quarter, Whole business, Leads.

Name the report, then Share it with the people who read it as viewers. They do not need access to the spreadsheet: viewers see the data with the owner's credentials unless the data source is set to viewer's credentials.

## Keeping it fresh

Each Monday's run rewrites the tab, and Looker Studio picks the new rows up when its cached copy of the sheet expires. To see them at once, use View, Refresh data in the report. Editing the tab by hand is pointless: the next run writes it again from the stored reports.
