import Anthropic from "@anthropic-ai/sdk";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type {
  Completion,
  CompletionRequest,
  JsonSchema,
  ModelProvider,
} from "../../application/model-provider.ts";
import type { AnthropicEffort } from "./anthropic-efforts.ts";

export interface AnthropicSettings {
  readonly apiKey: string;
  readonly model: string;
  readonly effort: AnthropicEffort;
  readonly timeoutMilliseconds: number;
}

const maxTokens = 16_000;
const baseUrl = "https://api.anthropic.com";

// Talks to the Messages API through the official SDK. fetch is passed in so
// tests can stand in for the server, and the SDK does not retry: the run log
// retries transient failures itself. The address and credentials are set here,
// so the SDK's own environment variables, such as ANTHROPIC_BASE_URL, are not
// read and only the service's configuration applies.
export function createAnthropicModelProvider(
  settings: AnthropicSettings,
  fetchFunction: typeof fetch,
): ModelProvider {
  const client = new Anthropic({
    baseURL: baseUrl,
    apiKey: settings.apiKey,
    authToken: null,
    fetch: fetchFunction,
    maxRetries: 0,
    timeout: settings.timeoutMilliseconds,
  });

  return {
    provider: "anthropic",
    model: settings.model,
    async complete(request) {
      let message: Anthropic.Beta.BetaMessage;
      try {
        message = await client.beta.messages.create(toMessageParams(request, settings));
      } catch (error) {
        throw classifyError(error, settings);
      }
      return toCompletion(message);
    },
  };
}

function toMessageParams(
  request: CompletionRequest,
  settings: AnthropicSettings,
): Anthropic.Beta.MessageCreateParamsNonStreaming {
  const system = request.messages
    .filter(({ role }) => role === "system")
    .map(({ content }) => content)
    .join("\n\n");
  // No temperature: current models do not accept sampling settings. The
  // request's temperature is for the other providers.
  return {
    model: settings.model,
    max_tokens: maxTokens,
    ...(system === "" ? {} : { system }),
    messages: request.messages.flatMap(({ role, content }) =>
      role === "system" ? [] : [{ role, content }],
    ),
    output_config: {
      effort: settings.effort,
      ...(request.responseSchema === undefined
        ? {}
        : { format: toOutputFormat(request.responseSchema) }),
    },
    // A request the model declines is answered by the fallback the API picks.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  };
}

// The SDK moves keywords the API does not accept, such as length limits, into
// descriptions. Only the schema is sent; Zod checks the answer afterwards.
function toOutputFormat(schema: JsonSchema): Anthropic.Beta.BetaJSONOutputFormat {
  const { $schema: _dialect, ...rest } = schema;
  const format = jsonSchemaOutputFormat({ ...rest, type: "object" } as { type: "object" });
  return { type: "json_schema", schema: format.schema };
}

function toCompletion(message: Anthropic.Beta.BetaMessage): Completion {
  if (message.stop_reason === "refusal") {
    const category = message.stop_details?.category ?? "no category given";
    throw permanentFailure(`The Anthropic API declined to answer (${category})`);
  }
  if (message.stop_reason === "max_tokens") {
    throw permanentFailure("The Anthropic API cut the answer off at its length limit");
  }
  const text = message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  return {
    text,
    model: message.model,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
}

function classifyError(error: unknown, settings: AnthropicSettings): Error {
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    return permanentFailure(
      `The Anthropic API refused the API key (${error.status}). Check ANTHROPIC_API_KEY`,
    );
  }
  if (error instanceof Anthropic.NotFoundError) {
    return permanentFailure(
      `Model ${settings.model} is not available in the Anthropic API: ${error.message}`,
    );
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
    return transientFailure(`The Anthropic API answered ${error.status}: ${error.message}`, error);
  }
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return transientFailure(
      `The Anthropic API did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
      error,
    );
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return transientFailure("The Anthropic API is not reachable", error);
  }
  if (error instanceof Anthropic.APIError && error.status === 402) {
    return permanentFailure("The Anthropic API refused the request for billing. Check the account");
  }
  if (error instanceof Anthropic.APIError) {
    return permanentFailure(`The Anthropic API answered ${error.status}: ${error.message}`);
  }
  return permanentFailure("The Anthropic API call failed", error);
}
