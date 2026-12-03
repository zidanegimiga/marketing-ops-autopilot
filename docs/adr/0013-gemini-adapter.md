# 0013. Gemini adapter

Date: 2026-12-04
Status: Proposed

## Context

The default local model, `qwen2.5:7b`, needs about 5 GB of disk and 6 GB of memory, and the smaller model already installed scores too low on the contact extraction evaluation to be useful. Decision 0004 lists Gemini as an optional hosted provider. Its free tier is enough for development and recording, and every piece of data in this project is invented, so the free tier's training terms do not matter here.

## Decision

- A `gemini` adapter behind the existing `ModelProvider` port, chosen with `MODEL_PROVIDER=gemini`. Ollama stays the default, so a fresh clone still runs with no key.
- Plain `fetch` against the REST `generateContent` endpoint, like the Ollama adapter. One endpoint does not justify an SDK.
- Structured output uses `responseMimeType: application/json` with `responseJsonSchema`, so the same Zod schema drives both providers. The answer is still checked with Zod (decision 0011).
- The key is sent in the `x-goog-api-key` header, never the URL, so it stays out of request logs. Error messages name the setting to check, never the key.
- Errors: 429 and 5xx are transient; a rejected key, an unknown model, other 4xx answers and refusals are permanent.
- Settings: `GEMINI_API_KEY` (required when Gemini is chosen, empty in `.env.example`) and `GEMINI_MODEL` (default `gemini-3.5-flash-lite`).

## Consequences

- Evaluations and demo runs no longer depend on local disk or memory.
- The free tier has rate limits. A 429 is retried with backoff by the run log, and the evaluation command stops on it rather than scoring cases as failures.
- Requests leave the machine, which is acceptable only because the data is invented. A real business would need a paid tier with terms that exclude training.
