# 0010. Webhook signatures and intake

Date: 2026-12-03
Status: Proposed

## Context

Website forms, n8n and later vendors send events to the service over HTTP. Anyone who finds the URL could post fake leads, and a sender that times out will post the same event again. The sender also should not wait while a run calls a model, a CRM and Slack, with retries.

## Decision

- **Endpoint:** `POST /webhooks/:workflow` with a JSON body.
- **Headers:**
  - `x-autopilot-event-id`: the sender's id for the event. It becomes the run's trigger key, so a repeated event never starts a second run.
  - `x-autopilot-signature`: `t=<unix seconds>,v1=<hex HMAC>`.
- **Signature:** HMAC SHA-256 with a shared secret over `<t>.<event id>.<raw body>`. Signing the raw bytes, not re-serialised JSON, means sender and receiver agree exactly. Signing the event id stops a captured body being replayed under a new id. The comparison is constant time.
- **Freshness:** a timestamp more than 5 minutes from the server clock is rejected, which limits replays.
- **Verification happens before the body is parsed**, so unsigned requests cost almost nothing.
- **Responses:**
  - `202` with the run id: accepted, the run continues in the background.
  - `200` with the earlier run id: a duplicate event.
  - `401`: the signature is missing, malformed, expired or wrong.
  - `400`: the event id header is missing or invalid.
  - `404`: no such workflow.
  - `422`: the body does not match the workflow's input schema. Nothing is recorded.
- **Background execution** goes through a `RunScheduler` port. The first adapter runs in the same process and waits for pending runs on shutdown. A queue can replace it later without touching the use cases.
- **Secret:** `WEBHOOK_SIGNING_SECRET`, at least 32 characters, from the local env file only.

## Consequences

- n8n signs requests with its Crypto node before calling the service. A small command in the repository signs and sends fixture payloads for testing and recording.
- A run accepted just before a crash stays `running` and is not picked up again. The console will show it; a durable queue would close that gap if it ever matters.
- Rotating the secret means a short window where the sender and the service must change together. Supporting two secrets at once can be added when needed.
