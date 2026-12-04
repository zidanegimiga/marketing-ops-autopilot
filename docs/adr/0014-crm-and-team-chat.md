# 0014. CRM and team chat

Date: 2026-12-04
Status: Proposed

## Context

After a lead is scored and routed (decision 0012), the business needs two things within a minute: the lead in the CRM as a contact with a deal, and the assigned rep told in Slack, with a reply already drafted. HubSpot and Slack are the first real vendors, and later workflows (report, content, triage) also post to Slack and read HubSpot. The demo must still run with no accounts.

## Decision

### Ports

- `Crm` in its own module: find or create a contact, and create a deal linked to it. The deal carries the lead's grade, score, service and assigned rep as plain fields; the adapter decides how they are stored.
- `TeamChat` in its own module: post a message made of a headline, labelled fields, text sections and links. The Slack adapter turns that into Block Kit; other adapters render it their own way. The lead module builds the message and never sees Block Kit.

### Adapters, chosen by configuration

- `CRM=memory` (default) keeps contacts and deals in the process. `CRM=hubspot` uses the HubSpot CRM v3 API with a private app token.
- `TEAM_CHAT=log` (default) writes messages to the service log. `TEAM_CHAT=slack` posts with `chat.postMessage` using a bot token.
- Both real adapters use plain `fetch`, like the model adapters, with a 15 second timeout.

### HubSpot

- Contacts are matched by email, then by phone, before one is created. Existing contacts get missing details filled in; their lifecycle stage is never changed.
- Deals carry five custom properties: `autopilot_key` (the step's idempotency key), `lead_grade`, `lead_score`, `lead_service` and `assigned_rep`. Before creating a deal the adapter searches for one with the same key, so a step retried after a lost response does not create a second deal. HubSpot's search lags a few seconds behind writes, which the retry backoff covers.
- `pnpm hubspot:setup` creates the custom properties and can be run again safely. If someone deletes or changes one of them in HubSpot, deal creation fails as a permanent error, the run is dead-lettered, and the fix is to run the setup again and resend the run.
- Errors: 429 and 5xx are transient; a rejected token, missing scopes and validation errors are permanent and name what HubSpot rejected.

### Slack

- Slack answers HTTP 200 with `ok: false` for most errors, so the adapter reads the error code: rate limits and Slack outages are transient; bad tokens, missing scopes and unknown channels are permanent.
- Slack has no idempotency key for messages. The run log only posts once per step, so a duplicate needs the post to succeed and its answer to be lost. That is accepted for alerts.
- Reps are named in the message. Mentioning them with `@` needs their Slack user ids, which come in with the buttons in the next step.

### Drafted reply

- A model step writes the first reply in the rep's name: an email when there is an address, otherwise a short text message for SMS or WhatsApp. No prices, no promised dates, no placeholders.
- It has its own evaluation in `fixtures/evaluations/reply-drafting.json`, which needed one more kind of check: `notMatches`, for text that must not appear.

## Consequences

- A lead now ends up in HubSpot and in Slack, and a fresh clone still runs everything with the memory CRM and the log chat.
- The HubSpot field-change failure in the demo is a real failure mode with a documented fix.
- Sending the drafted reply, editing it and the escalation after two hours come next, with Slack interactivity.
