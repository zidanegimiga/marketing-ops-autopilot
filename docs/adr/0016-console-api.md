# 0016. Console API

Date: 2026-12-04
Status: Proposed

## Context

The operations console (decision 0002) shows every run with its status and failure reason, the dead-letter list, a resend button and the time saved this week. It reads all of that from the run log through the automation service, which owns the data (decision 0003). The console is for the owner and the ops person, not the public, and runs hold names, phone numbers and messages from leads.

## Decision

### Routes

All under `/api/console`, answering JSON:

- `GET /runs`: newest first, filtered by `status` and `workflow`, `limit` from 1 to 200 (default 50). Paged with a `before` cursor from the previous page, so new runs arriving between pages do not shift what the next page shows.
- `GET /runs/:id`: the run with its input and every step: status, attempts, last error and output.
- `POST /runs/:id/resend`: answers 202 straight away and runs in the background, like a webhook. 409 when the run is not in the dead-letter list, 404 when there is no such run.
- `GET /summary`: for the current week, minutes saved, runs by workflow and status, and the number of runs waiting in the dead-letter list.

### Access

- Every console route needs `Authorization: Bearer <CONSOLE_API_TOKEN>`. The token is at least 32 characters, required like the webhook secret, and compared in constant time.
- The console asks for the token once and keeps it for the browser session. The browser reaches the service through the console's own server, so no cross-origin access is opened.
- Inputs and step outputs are shown in full: finding out why a lead failed needs them. They never appear in logs.

### Resend

- Reopening a run is a conditional update from `dead_lettered` to `running`. Two presses of Resend, or two people, reopen it once; the second gets 409.
- The run then goes to the same scheduler as new runs, so it finishes before the service shuts down.

### Week

- The week starts on Monday at midnight in `TIME_ZONE` (default `Africa/Nairobi`), the business's own time, not the server's.
- Minutes saved count runs that succeeded this week; a resent run counts in the week it finally succeeded.

### Storage

- A migration adds an index on `runs (started_at desc, id desc)` for the list and its cursor.
- Both run repositories gain list, step and summary queries, covered by the shared contract tests.

## Consequences

- The console needs no database access and no secrets beyond its own token.
- Anyone holding the token can read lead details and resend runs. That is the point of the console; the token stays out of the repository and the browser bundle.
- Week totals change at midnight Sunday Nairobi time whatever zone the server runs in.
