# 0021. Weekly report delivery

Date: 2026-12-04
Status: Proposed

## Context

Decision 0020 builds the report table from the exports. The rest of the report is keeping the table, writing the few lines the owner reads on Monday, posting them to the marketing channel, and running it every Monday without anyone starting it.

The written part is the risk. A first version let the model write sentences with figures in them and checked that every figure it quoted was somewhere in the table. That passed the checks and was still wrong: "Email cost per lead rose 34%" used a real figure from another row, and one summary said leads fell in a week they rose. A check on figures alone cannot tell which row a figure came from.

## Decision

### Keeping the report

- Two tables. `weekly_reports` holds one report per week (its Monday is the key), the run that made it, when it was saved, and the summary outcome as JSON. `weekly_report_rows` holds the table in long form: one row per channel and metric, with this week, last week and the change.
- Long rows rather than a column per metric, so a new metric is a new row and not a migration, and the sheet and dashboard in the next part can read them as they are.
- Reporting a week again replaces its report in one transaction. The latest run is the report; the run log keeps the history of every run.
- A `ReportRepository` port with a Postgres adapter and an in-memory one, checked by the same contract tests, picked by the run store registry like the other stores.

### The written summary

The model chooses what to talk about and says what it means. It never writes a figure.

- **The model picks rows, from a list.** It is given the totals, then the rows it may pick, each named like `google_ads leads`. The schema lists those names, so a model with structured output cannot pick a row the table does not have, or one with nothing to compare.
- **The service writes every figure.** Each picked row becomes "Google Ads leads: 13, up 62.5% on last week." followed by the model's note. The headline is the business's leads the same way. Figures, directions and rounding come from the table, so they cannot be wrong or attached to the wrong channel.
- **The row worth a look is a rule, not a choice.** It is the channel that lost the most leads, counted in leads, or, when no channel lost leads, the one whose cost per lead rose most. Either must move by at least 10%, below which a week's change is noise. The model only writes its note. A highlight that repeats it, or another highlight, is left out.
- **Notes are checked.** A note with digits is refused, since figures come from the table. A note that speaks of only one direction ("fell", "rose") must agree with its row. A summary with problems gets one more try with them listed; after that, notes with problems are emptied and the figures stay.
- **The figures are always posted.** The summary is left out of the message when nothing usable remains, or when the model's answer is not valid JSON twice. A model that cannot be reached fails the step, which is retried like any other.
- The `report-summary` evaluation runs three invented weeks (a storm week, a steady week and a slow one) and checks that the summary is written without dropped notes, that the right row is worth a look, and that the notes have no exclamation marks.

What the checks cannot catch: a note can still say something untrue in words, such as naming a cause the table does not show. The figures next to it are right, so the owner can see when a note does not fit them.

### Posting the report

- The message gives leads, cost per lead, ad spend and website sessions with their change, the summary, then a by-channel table (leads, change, spend, cost per lead) in a code block so the columns line up in Slack.
- It goes to a second team chat destination, `marketing`. `SLACK_MARKETING_CHANNEL` sets it; until it is set, the report goes to the leads channel.

### Running it every Monday

- A second n8n workflow: a Schedule Trigger every Monday at 07:00 in `TIME_ZONE`, a Code node that signs an empty body, and a POST to the service's `weekly-report` webhook, tried three times five seconds apart. The service picks the week that just ended.
- The event id is `weekly-report-<date>`, so a schedule that fires twice on a Monday starts one run.
- To report a past week again, for example after replacing an export, send `{"week": "<Monday>"}` to the same webhook with a new event id, or resend the failed run from the console.

### Configuration

- `MARKETING_DATA` picks where figures come from; `exports` is the only adapter so far. `MARKETING_EXPORTS_DIRECTORY` is the exports folder, relative to the repository root unless absolute, and defaults to the sample exports.

## Consequences

- The owner gets a correct table every Monday, even in a week the model writes nothing usable.
- The summary reads more like a filled-in form than free writing. That is the price of figures that are always right.
- The direction check only judges notes that use one direction's words. A note such as "fewer storms, so leads cost less" on a row that rose is not caught.
- A small local model writes plain, generic notes. A larger one writes better notes through the same checks.
