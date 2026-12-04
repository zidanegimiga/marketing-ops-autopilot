import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type {
  Completion,
  CompletionRequest,
  JsonSchema,
  ModelProvider,
} from "../../application/model-provider.ts";

export interface GroqSettings {
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMilliseconds: number;
}

const url = "https://api.groq.com/openai/v1/chat/completions";

const completionResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullable().optional() }),
        finish_reason: z.string().nullable().optional(),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
    })
    .optional(),
  model: z.string().optional(),
});

const errorBodySchema = z.object({
  error: z.object({
    message: z.string(),
    code: z.string().optional(),
    failed_generation: z.string().optional(),
  }),
});

type ErrorBody = z.infer<typeof errorBodySchema>["error"];

// Talks to Groq's chat completions API, which follows the OpenAI shape. fetch
// is passed in so tests can stand in for the server. The key travels in a
// header, never in the URL, so it stays out of request logs.
export function createGroqModelProvider(
  settings: GroqSettings,
  fetchFunction: typeof fetch,
): ModelProvider {
  return {
    provider: "groq",
    model: settings.model,
    async complete(request) {
      const response = await post(
        toCompletionBody(request, settings.model),
        settings,
        fetchFunction,
      );
      if (response.ok) {
        return toCompletion(await response.json(), settings.model);
      }
      const error = await readError(response);
      if (response.status === 400 && error !== undefined && isAnswerOutsideSchema(error)) {
        // The model answered, but not in the schema. Returned as an answer, so
        // the caller's check asks once more with the problems listed.
        return { text: error.failed_generation ?? "", model: settings.model };
      }
      throw describeHttpFailure(response, error, settings.model);
    },
  };
}

function toCompletionBody(request: CompletionRequest, model: string) {
  return {
    model,
    messages: request.messages.map(({ role, content }) => ({ role, content })),
    temperature: request.temperature,
    ...(request.responseSchema === undefined
      ? {}
      : {
          // Not strict: strict mode needs every property required and every
          // object closed, which the shared Zod schemas are not.
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "answer",
              schema: withoutSchemaDialect(request.responseSchema),
              strict: false,
            },
          },
        }),
  };
}

// Zod adds a "$schema" line naming the JSON Schema version; Groq does not
// need it.
function withoutSchemaDialect(schema: JsonSchema): JsonSchema {
  const { $schema: _dialect, ...rest } = schema;
  return rest;
}

async function post(
  body: unknown,
  settings: GroqSettings,
  fetchFunction: typeof fetch,
): Promise<Response> {
  try {
    return await fetchFunction(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(settings.timeoutMilliseconds),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw transientFailure(
        `Groq did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
        error,
      );
    }
    throw transientFailure("Groq is not reachable", error);
  }
}

async function readError(response: Response): Promise<ErrorBody | undefined> {
  const parsed = errorBodySchema.safeParse(await response.json().catch(() => undefined));
  return parsed.success ? parsed.data.error : undefined;
}

function isAnswerOutsideSchema(error: ErrorBody): boolean {
  return (
    error.code === "json_validate_failed" ||
    /does not match the expected schema|failed to generate json/i.test(error.message)
  );
}

function describeHttpFailure(
  response: Response,
  error: ErrorBody | undefined,
  model: string,
): Error {
  const detail = error?.message ?? response.statusText;
  if (response.status === 401 || response.status === 403) {
    return permanentFailure(`Groq refused the API key (${response.status}). Check GROQ_API_KEY`);
  }
  if (response.status === 404) {
    return permanentFailure(`Model ${model} is not available in Groq: ${detail}`);
  }
  const message = `Groq answered ${response.status}: ${detail}`;
  // 498 is Groq's own status for a full capacity tier.
  return response.status === 429 || response.status === 498 || response.status >= 500
    ? transientFailure(message)
    : permanentFailure(message);
}

function toCompletion(body: unknown, requestedModel: string): Completion {
  const parsed = completionResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw permanentFailure("Groq sent an answer in an unexpected shape");
  }
  const { choices, usage, model } = parsed.data;
  const [choice] = choices;
  if (choice?.finish_reason === "length") {
    throw permanentFailure("Groq cut the answer off at its length limit");
  }
  return {
    text: choice?.message.content ?? "",
    model: model ?? requestedModel,
    ...(usage?.prompt_tokens === undefined ? {} : { inputTokens: usage.prompt_tokens }),
    ...(usage?.completion_tokens === undefined ? {} : { outputTokens: usage.completion_tokens }),
  };
}
