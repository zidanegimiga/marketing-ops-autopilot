import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type {
  Completion,
  CompletionRequest,
  JsonSchema,
  ModelProvider,
} from "../../application/model-provider.ts";

export interface GeminiSettings {
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMilliseconds: number;
}

const baseUrl = "https://generativelanguage.googleapis.com/v1beta";

// Finish reasons that mean Gemini would not answer, rather than could not.
const refusals = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"]);

const generateResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }).optional(),
        finishReason: z.string().optional(),
      }),
    )
    .min(1),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
    })
    .optional(),
  modelVersion: z.string().optional(),
});

const errorBodySchema = z.object({ error: z.object({ message: z.string() }) });

// Talks to the Gemini REST API. fetch is passed in so tests can stand in for
// the server. The key travels in a header, never in the URL, so it stays out
// of request logs.
export function createGeminiModelProvider(
  settings: GeminiSettings,
  fetchFunction: typeof fetch,
): ModelProvider {
  const url = `${baseUrl}/models/${encodeURIComponent(settings.model)}:generateContent`;

  return {
    provider: "gemini",
    model: settings.model,
    async complete(request) {
      const response = await post(url, toGenerateBody(request), settings, fetchFunction);
      if (!response.ok) {
        throw await describeHttpFailure(response, settings.model);
      }
      return toCompletion(await response.json(), settings.model);
    },
  };
}

function toGenerateBody(request: CompletionRequest) {
  const system = request.messages.filter((message) => message.role === "system");
  const conversation = request.messages.filter((message) => message.role !== "system");
  return {
    ...(system.length === 0
      ? {}
      : { systemInstruction: { parts: system.map((message) => ({ text: message.content })) } }),
    contents: conversation.map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    })),
    generationConfig: {
      temperature: request.temperature,
      ...(request.responseSchema === undefined
        ? {}
        : {
            responseMimeType: "application/json",
            responseJsonSchema: withoutSchemaDialect(request.responseSchema),
          }),
    },
  };
}

// Zod adds a "$schema" line naming the JSON Schema version; Gemini does not
// need it.
function withoutSchemaDialect(schema: JsonSchema): JsonSchema {
  const { $schema: _dialect, ...rest } = schema;
  return rest;
}

async function post(
  url: string,
  body: unknown,
  settings: GeminiSettings,
  fetchFunction: typeof fetch,
): Promise<Response> {
  try {
    return await fetchFunction(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": settings.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(settings.timeoutMilliseconds),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw transientFailure(
        `Gemini did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
        error,
      );
    }
    throw transientFailure("Gemini is not reachable", error);
  }
}

async function describeHttpFailure(response: Response, model: string): Promise<Error> {
  const parsedBody = errorBodySchema.safeParse(await response.json().catch(() => undefined));
  const detail = parsedBody.success ? parsedBody.data.error.message : response.statusText;

  if (response.status === 401 || response.status === 403) {
    return permanentFailure(
      `Gemini refused the API key (${response.status}). Check GEMINI_API_KEY`,
    );
  }
  if (response.status === 404) {
    return permanentFailure(`Model ${model} is not available in Gemini: ${detail}`);
  }
  const message = `Gemini answered ${response.status}: ${detail}`;
  return response.status === 429 || response.status >= 500
    ? transientFailure(message)
    : permanentFailure(message);
}

function toCompletion(body: unknown, requestedModel: string): Completion {
  const parsed = generateResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw permanentFailure("Gemini sent an answer in an unexpected shape");
  }
  const { candidates, usageMetadata, modelVersion } = parsed.data;
  const [candidate] = candidates;
  if (candidate?.finishReason !== undefined && refusals.has(candidate.finishReason)) {
    throw permanentFailure(`Gemini declined to answer (${candidate.finishReason})`);
  }
  const text = (candidate?.content?.parts ?? []).map((part) => part.text ?? "").join("");
  return {
    text,
    model: modelVersion ?? requestedModel,
    ...(usageMetadata?.promptTokenCount === undefined
      ? {}
      : { inputTokens: usageMetadata.promptTokenCount }),
    ...(usageMetadata?.candidatesTokenCount === undefined
      ? {}
      : { outputTokens: usageMetadata.candidatesTokenCount }),
  };
}
