import { z } from "zod";
import { permanentFailure } from "../../../runs/domain/step-failure.ts";
import type {
  Completion,
  CompletionRequest,
  ModelProvider,
} from "../../application/model-provider.ts";
import { describeHttpFailure, type OllamaSettings, post } from "./ollama-http.ts";

const chatResponseSchema = z.object({
  model: z.string(),
  message: z.object({ content: z.string() }),
  prompt_eval_count: z.number().optional(),
  eval_count: z.number().optional(),
});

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
