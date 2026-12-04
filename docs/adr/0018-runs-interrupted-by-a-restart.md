# 0018. Runs interrupted by a restart

Date: 2026-12-04
Status: Proposed

## Context

Runs execute inside the service process (decision 0005). If the process stops while a run is in progress, from a deploy, a crash or someone pressing Ctrl+C, the run stays `running` in the log for good. Resend only accepts dead letters, so nothing can pick it up again, and the console shows it as running forever.

## Decision

- When the service starts, before it accepts requests, every run still marked `running` is moved to the dead-letter list with the reason "The service stopped during this run. Resend it to continue." Each one raises the usual failure alert.
- Resending continues from the step that was in progress: steps that had succeeded are skipped as on any resend, and every vendor call carries its idempotency key, so a call that went out just before the stop is not repeated where the vendor supports it.
- If the run store cannot be reached at startup, the service logs it and starts anyway, so the health route can report the database as down. The runs are moved on the next start.
- This assumes one service instance, which is how the project runs. With several, a starting instance would take over runs another one is still working on. That needs a lease per run (an owner and a heartbeat) and gets its own decision if the service ever scales out.

## Consequences

- A restart never leaves a run stranded; the console shows it as a dead letter with a clear reason.
- A shutdown already waits for runs in progress to finish (decision 0005), so only crashes and forced stops leave runs behind.
