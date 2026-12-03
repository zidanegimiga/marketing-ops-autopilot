import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type {
  Completion,
  CompletionRequest,
  ModelProvider,
} from "../../application/model-provider.ts";

export interface OllamaSettings {
  readonly baseUrl: string;
  readonly model: string;
  readonly timeoutMilliseconds: number;
}

const chatResponseSchema = z.object({
  model: z.string(),
  message: z.object({ content: z.string() }),
  prompt_eval_count: z.number().optional(),
  eval_count: z.number().optional(),
});

const errorBodySchema = z.object({ error: z.string() });

// Talks to Ollama's /api/chat endpoint. fetch is passed in so tests can stand
// in for the server.
export function createOllamaModelProvider(
  settings: OllamaSettings,
  fetchFunction: typeof fetch,
): ModelProvider {
  const chatUrl = new URL("/api/chat", settings.baseUrl).toString();

  return {
    provider: "ollama",
    model: settings.model,
    async complete(request) {
      const response = await post(
        chatUrl,
        toChatBody(settings.model, request),
        settings,
        fetchFunction,
      );
      if (!response.ok) {
        throw await describeHttpFailure(response, settings.model);
      }
      return toCompletion(await response.json());
    },
  };
}

function toChatBody(model: string, request: CompletionRequest) {
  return {
    model,
    messages: request.messages,
    stream: false,
    ...(request.responseSchema === undefined ? {} : { format: request.responseSchema }),
    options: { temperature: request.temperature },
  };
}

async function post(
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

async function describeHttpFailure(response: Response, model: string): Promise<Error> {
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

function toCompletion(body: unknown): Completion {
  const parsed = chatResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw permanentFailure("Ollama sent an answer in an unexpected shape");
  }
  const { model, message, prompt_eval_count, eval_count } = parsed.data;
  return {
    text: message.content,
    model,
    ...(prompt_eval_count === undefined ? {} : { inputTokens: prompt_eval_count }),
    ...(eval_count === undefined ? {} : { outputTokens: eval_count }),
  };
}
