# 0011. Ollama adapter and evaluations

Date: 2026-12-03
Status: Proposed

## Context

Decision 0004 puts every model behind one port with Ollama as the default. This record settles how the service talks to Ollama, how structured answers are checked, and how the AI steps are measured before they are trusted.

## Decision

### Port

- `ModelProvider` has one method, `complete`: chat messages in, text out, with an optional JSON schema the answer must follow. Each vendor adapter only translates that call.
- Structured output is handled once, above the adapters: the Zod schema is turned into JSON schema with Zod's own `z.toJSONSchema`, sent with the request, and the answer is parsed and validated with the same Zod schema. If it does not fit, the model is asked once more with the problems listed. A second miss is a permanent step failure.
- Adapters classify their errors for the run log: timeouts, refused connections, 429 and 5xx are transient; other 4xx answers and a missing model are permanent.
- Tests use a scripted provider that returns prepared answers and records what it was asked. It is not selectable by configuration.

### Ollama

- Plain `fetch` against Ollama's `/api/chat` with `stream: false`. One endpoint does not justify an SDK.
- `fetch` is passed in from the composition root, so adapter tests run without a network.
- Settings: `MODEL_PROVIDER=ollama`, `OLLAMA_BASE_URL`, `OLLAMA_MODEL` (default `qwen2.5:7b`), `MODEL_TIMEOUT_SECONDS`.
- On macOS, Ollama runs as the native app so it can use the GPU. Docker Compose also defines an `ollama` service under the `ollama` profile for Linux machines; it is not started by `pnpm db:up`.

### Evaluations

- Each AI task has an evaluation: invented cases in `fixtures/evaluations/`, checks on the output (field equals, field matches, field absent), and a pass threshold.
- A case passes when every check passes. An evaluation passes when the share of passing cases reaches its threshold.
- `pnpm evaluate` runs them against the configured provider, prints a table per case and exits non-zero below a threshold. It is separate from `pnpm check` because it needs a running model and takes minutes.
- The model default is confirmed or changed after the first full evaluation run, recorded in decision 0004.

## Consequences

- Swapping in Groq, Gemini or Anthropic later is one adapter implementing `complete`; structured output and evaluations work unchanged.
- Evaluation scores depend on the model and its version, so a score is only meaningful next to the model name, which the report prints.
