# 0005. Reliability of runs

Date: 2026-12-03
Status: Proposed

## Context

Automations fail quietly. A lead that never reaches a rep is lost money. The demo shows a run breaking after a HubSpot field change, the fix, and a resend that does not create duplicates.

## Decision

- **Signed webhooks.** Every incoming webhook carries an HMAC SHA-256 signature and a timestamp over the raw body. Requests with a bad signature or an old timestamp are rejected.
- **Run log.** Every workflow run is a row in Postgres with its input, status, steps, failure reason and time saved.
- **Idempotency.** Every outgoing call has an idempotency key derived from the run and the step. A step that already succeeded is skipped on resend; vendor calls use upsert or search-before-create where the vendor has no idempotency header.
- **Retries.** Transient failures (timeouts, 429, 5xx) retry with exponential backoff and jitter, up to a limit.
- **Dead letters.** Permanent failures, or retries exhausted, move the run to a dead-letter list, shown in the console, with a Slack alert.
- **Resend.** The console resends a dead-lettered run from the failed step, using the same idempotency keys.

## Consequences

- Each adapter has to classify its errors as transient or permanent.
- The run log doubles as the source for the "time saved this week" figure.
