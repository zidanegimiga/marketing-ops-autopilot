import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";

export interface OllamaSettings {
  readonly baseUrl: string;
  readonly model: string;
  readonly timeoutMilliseconds: number;
}

const errorBodySchema = z.object({ error: z.string() });

// Shared by the chat and embedding adapters, so both classify failures the
// same way.
export async function post(
  url: string,
  body: unknown,
  settings: OllamaSettings,
  fetchFunction: typeof fetch,
): Promise<Response> {
  try {
    return await fetchFunction(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(settings.timeoutMilliseconds),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw transientFailure(
        `Ollama did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
        error,
      );
    }
    throw transientFailure(`Ollama is not reachable at ${settings.baseUrl}`, error);
  }
}

export async function describeHttpFailure(response: Response, model: string): Promise<Error> {
  const parsedBody = errorBodySchema.safeParse(await response.json().catch(() => undefined));
  const detail = parsedBody.success ? parsedBody.data.error : response.statusText;

  if (response.status === 404) {
    return permanentFailure(
      `Model ${model} is not available in Ollama. Pull it with: ollama pull ${model}`,
    );
  }
  const message = `Ollama answered ${response.status}: ${detail}`;
  return response.status === 429 || response.status >= 500
    ? transientFailure(message)
    : permanentFailure(message);
}
