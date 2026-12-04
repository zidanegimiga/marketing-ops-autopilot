# 0015. Reply actions and escalation

Date: 2026-12-04
Status: Proposed

## Context

The lead alert in Slack carries a drafted reply (decision 0014). The rep should be able to send it as it is, edit it first, or say they replied another way, and the sales lead should hear about any lead still waiting for a reply two hours later. Slack calls back over HTTP when a button is pressed and expects an answer within three seconds.

## Decision

### Stored replies

- Each drafted reply is saved as a `lead_replies` row: who it is for, the draft, the rep, the Slack message it was posted in and what that message said, and when it is due for escalation. Keeping the message lets the service show it again with the buttons replaced by who sent the reply. Buttons carry only the reply id, never the text.
- Statuses: `awaiting` until the rep acts, then `sent`. Escalation is recorded separately, because an escalated reply can still be sent.
- Marking a reply sent is a conditional update, so two clicks can never both count.

### Every action is a run

- A button press or an escalation becomes a run of its own workflow, accepted through the same `acceptRun` as webhooks:
  - `send-lead-reply`: send the email (or skip it for text messages the rep sent from their phone), mark the reply sent, and update the Slack message.
  - `escalate-lead-reply`: if the reply is still waiting, post in the alert's thread naming the rep and the sales lead, then mark it escalated.
- The trigger key is `send:<reply id>` or `escalate:<reply id>`, so a double click, a retried Slack callback or two service instances checking at once cannot send or escalate twice.
- These runs get retries, the dead-letter list, resend and the console view with no extra code. The Slack endpoint only checks the request and accepts the run, so it answers well within three seconds.

### Slack interactivity

- `POST /slack/interactions`, verified with Slack's own signing scheme: HMAC SHA-256 with `SLACK_SIGNING_SECRET` over `v0:<timestamp>:<raw body>`, five minutes of tolerance, constant-time comparison. It sits in its own route scope, like the webhook route.
- Buttons: **Send** and **Edit** for emails; **Open in WhatsApp** (a link with the text filled in) and **Mark as sent** for text messages, since there is no free SMS provider.
- **Edit** opens a Slack form with the subject and body filled in. Opening it has to happen inside the three seconds, so it is the one action done in the request itself. Submitting the form accepts a `send-lead-reply` run with the edited text.
- The team chat port gains generic buttons, threads, message updates and a form, so the lead module still never builds Block Kit.
- Reps and the sales lead are mentioned by Slack user id when `SLACK_USER_IDS` maps their ids; otherwise by name.

### Email

- An `EmailSender` port with a `log` adapter (default) and a `brevo` adapter for Brevo's transactional API (free plan: 300 emails a day). Plain text, sent from `EMAIL_FROM_ADDRESS` with the rep's name as the sender name.
- Brevo has no idempotency key. The run log sends once per step, so a duplicate needs the send to succeed and its answer to be lost, the same trade-off as Slack posts.

### Escalation

- An in-process sweeper checks every `ESCALATION_CHECK_SECONDS` (default 60) for replies past their due time and accepts an `escalate-lead-reply` run for each. The due time is `REPLY_ESCALATION_MINUTES` (default 120) after the draft was saved, and lives in the database, so a restart loses nothing.
- The sweeper stops before the service closes, like the run scheduler.

## Consequences

- Lead follow-up is complete end to end: form, CRM, Slack, the rep's reply and the escalation.
- Button presses show up in the console as runs, including failed sends that can be resent.
- The rep's WhatsApp messages are outside the system; "Mark as sent" is the rep's word for it.
