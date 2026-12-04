# 0022. Report sheet and dashboard

Date: 2026-12-04
Status: Proposed

## Context

The Monday message answers "how did last week go". The owner also wants to see weeks side by side: leads by channel over a season, cost per lead creeping up on one platform. That is a dashboard, and Looker Studio is free, already in the business's Google account, and reads Google Sheets. The table lives in Postgres (decision 0021); the dashboard needs a copy it can read without access to the database.

## Decision

### The sheet is a copy the service rewrites

- One tab, `Report rows`, in a spreadsheet the owner creates. After each weekly report the service writes every stored week's rows to it, header first, oldest week first.
- Rewriting the whole history rather than adding the new week keeps the sheet right with no bookkeeping: a week reported again replaces its rows, and anyone editing the tab by hand is undone on Monday. A year of weeks is a few thousand rows, one request.
- The rows are written first and the rows left below them cleared after, so a dashboard reading at that moment never sees an empty tab. If the tab is missing it is added.
- Columns, one row per week, channel and metric as in the stored table:

| Column | Example | Notes |
| --- | --- | --- |
| Week start | 2026-11-30 | Written as typed, so Sheets stores a date |
| Weeks ago | 0 | 0 for the latest week in the sheet, 1 for the week before, and so on |
| Week end | 2026-12-06 | |
| Channel | Google Ads | "All channels" for the totals |
| Channel id | google_ads | Stable for filters if a label changes |
| Metric | Cost per lead | |
| Metric id | cost_per_lead | |
| Unit | kes | kes, count or percent |
| This week | 4456 | Empty when there is no figure |
| Last week | 6425 | |
| Change percent | -30.6 | Empty when there is nothing to compare |

- Figures are the table's own, rounded once (decision 0020), so the sheet, the dashboard and the Slack message agree.
- "Weeks ago" is there for the dashboard. Looker Studio has no simple filter for "the latest week in the data", and a date range such as "last 7 days" catches no Monday on some days and two on others. With the column, the latest week is `Weeks ago = 0` and the last quarter is `Weeks ago < 13`. It is right because the whole tab is rewritten each time.

### Where it runs

- A `ReportSheet` port with two adapters picked by `REPORT_SHEET`: `none` (the default, the step records that it skipped) and `google_sheets`.
- A step `update-sheet` runs after the Slack post, so a Google outage never holds up the Monday message. It fails like any other step and is resent from the console.
- The weekly report's step reads the history from `ReportRepository`, which gains a way to list every stored table.

### Google sign-in without a client library

- A Google Cloud service account with the Sheets API enabled. The owner shares the spreadsheet with the service account's email as an editor; the account sees nothing else.
- `GOOGLE_SERVICE_ACCOUNT_KEY_FILE` points to the key file Google gives, kept outside the repository. `GOOGLE_SHEETS_SPREADSHEET_ID` is the id from the spreadsheet's address.
- The adapter signs a one-hour JWT with the key (RS256, Node's `crypto`), exchanges it at `https://oauth2.googleapis.com/token` for an access token with the `spreadsheets` scope, and reuses the token until a minute before it expires. The Sheets calls (read the tab names, add the tab when missing, write values, clear what is left below) are plain `fetch` with the same timeout as the other integrations.
- Not `googleapis`: it is a very large package for four requests, and the token exchange is a documented two-step flow. Fewer dependencies to update and audit.
- Errors: a refused key or a spreadsheet that is not shared is permanent and says which; 429 and 5xx are transient. The private key never appears in a log or an error.

### The dashboard

- Looker Studio has no API to build a report. Its Linking API opens a new report already connected to a sheet, so `pnpm report:dashboard-link` prints that address for the configured spreadsheet, with the tab found by name.
- The charts are set up once by hand, following `docs/weekly-report-dashboard.md`: scorecards for leads, cost per lead and ad spend with the change on last week, leads by channel over time, and a by-channel table for a chosen week.
- Looker Studio reads the sheet itself with the owner's Google account. The service never talks to Looker Studio.

## Consequences

- The dashboard is a few clicks from a fresh spreadsheet, and the demo still runs with no Google account (`REPORT_SHEET=none`).
- The sheet is only as complete as the stored reports. With `RUN_STORE=memory` a restart starts it again from the next report.
- Looker Studio caches sheet data, so the dashboard can lag the sheet until its data is refreshed.
- Building the charts by hand is a one-off; the steps are written down rather than automated.
