import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import type { CompletionRequest } from "../../application/model-provider.ts";
import {
  type AnthropicSettings,
  createAnthropicModelProvider,
} from "./anthropic-model-provider.ts";

const settings: AnthropicSettings = {
  apiKey: "test-anthropic-key",
  model: "claude-opus-5-5",
  effort: "low",
  timeoutMilliseconds: 30_000,
};

const request: CompletionRequest = {
  messages: [
    { role: "system", content: "Extract the contact." },
    { role: "user", content: "Wanjiru, 00800" },
  ],
  responseSchema: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: { name: { type: "string", minLength: 1 } },
    required: ["name"],
    additionalProperties: false,
  },
  temperature: 0,
};

interface RecordedCall {
  readonly url: string;
  readonly headers: Headers;
  readonly body: Record<string, unknown>;
}

function fakeFetch(answer: () => Response | Promise<Response>) {
  const calls: RecordedCall[] = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    });
    return answer();
  }) as typeof fetch;
  return { fetchFunction, calls };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const message = (overrides: Record<string, unknown> = {}) => ({
  id: "msg_01",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content: [
    { type: "thinking", thinking: "", signature: "sig" },
    { type: "text", text: '{"name":' },
    { type: "text", text: '"Wanjiru"}' },
  ],
  stop_reason: "end_turn",
  stop_sequence: null,
  stop_details: null,
  usage: { input_tokens: 52, output_tokens: 8 },
  ...overrides,
});

const apiError = (type: string, text: string) => ({
  type: "error",
  error: { type, message: text },
});

async function failureOf(promise: Promise<unknown>): Promise<StepFailure> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof StepFailure) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a StepFailure");
}

describe("Anthropic model provider", () => {
  it("calls api.anthropic.com whatever ANTHROPIC_BASE_URL says", async () => {
    const before = process.env.ANTHROPIC_BASE_URL;
    process.env.ANTHROPIC_BASE_URL = "https://elsewhere.example";
    try {
      const { fetchFunction, calls } = fakeFetch(() => jsonResponse(200, message()));

      await createAnthropicModelProvider(settings, fetchFunction).complete(request);

      expect(calls[0]?.url).toMatch(/^https:\/\/api\.anthropic\.com\//);
    } finally {
      if (before === undefined) {
        delete process.env.ANTHROPIC_BASE_URL;
      } else {
        process.env.ANTHROPIC_BASE_URL = before;
      }
    }
  });

  it("sends the system prompt, the conversation, the effort and the schema, without temperature", async () => {
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse(200, message()));

    await createAnthropicModelProvider(settings, fetchFunction).complete(request);

    const [call] = calls;
    expect(call?.url).toMatch(/^https:\/\/api\.anthropic\.com\/v1\/messages(\?beta=true)?$/);
    expect(call?.headers.get("authorization")).toBe("Bearer test-anthropic-key");
    expect(call?.headers.get("anthropic-beta")).toBe("server-side-fallback-2026-07-01");
    expect(call?.body).toMatchObject({
      model: "claude-opus-5-5",
      max_tokens: 16_000,
      system: "Extract the contact.",
      messages: [{ role: "user", content: "Wanjiru, 00800" }],
      fallbacks: "default",
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: { type: "object", required: ["name"] } },
      },
    });
    expect(call?.body).not.toHaveProperty("temperature");
    // Keywords the API does not accept become descriptions.
    const { format } = (call?.body.output_config ?? {}) as {
      format: { schema: { properties: { name: Record<string, unknown> } } };
    };
    expect(format.schema).not.toHaveProperty("$schema");
    expect(format.schema.properties.name).toEqual({
      type: "string",
      description: "{minLength: 1}",
    });
  });

  it("leaves out the format when no schema is asked for", async () => {
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse(200, message()));

    await createAnthropicModelProvider(settings, fetchFunction).complete({
      messages: [{ role: "user", content: "Say hello" }],
      temperature: 0.2,
    });

    expect(calls[0]?.body).not.toHaveProperty("system");
    expect(calls[0]?.body.output_config).toEqual({ effort: "low" });
  });

  it("returns the text blocks joined, the model that answered and the token counts", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(200, message({ model: "claude-opus-5" })),
    );

    expect(await createAnthropicModelProvider(settings, fetchFunction).complete(request)).toEqual({
      text: '{"name":"Wanjiru"}',
      model: "claude-opus-5",
      inputTokens: 52,
      outputTokens: 8,
    });
  });

  it("fails for good when the whole fallback chain declines, naming the category", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(
        200,
        message({
          content: [],
          stop_reason: "refusal",
          stop_details: { type: "refusal", category: "cyber", explanation: "Declined." },
        }),
      ),
    );

    const failure = await failureOf(
      createAnthropicModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "permanent",
      message: "The Anthropic API declined to answer (cyber)",
    });
  });

  it("fails for good when the answer was cut off at the length limit", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(200, message({ stop_reason: "max_tokens" })),
    );

    const failure = await failureOf(
      createAnthropicModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure.kind).toBe("permanent");
    expect(failure.message).toContain("length limit");
  });

  it.each([
    [429, "rate_limit_error", "transient"],
    [500, "api_error", "transient"],
    [529, "overloaded_error", "transient"],
    [400, "invalid_request_error", "permanent"],
    [413, "request_too_large", "permanent"],
  ] as const)("treats status %i as %s", async (status, type, kind) => {
    const { fetchFunction, calls } = fakeFetch(() =>
      jsonResponse(status, apiError(type, "something happened")),
    );

    const failure = await failureOf(
      createAnthropicModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind,
      message: expect.stringContaining(`The Anthropic API answered ${status}`),
    });
    expect(calls).toHaveLength(1);
  });

  it.each([401, 403])("reports a rejected key on %i without repeating it", async (status) => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(status, apiError("authentication_error", "invalid x-api-key")),
    );

    const failure = await failureOf(
      createAnthropicModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure.kind).toBe("permanent");
    expect(failure.message).toContain("Check ANTHROPIC_API_KEY");
    expect(failure.message).not.toContain(settings.apiKey);
  });

  it("names the model when the API does not know it, and points to billing on 402", async () => {
    const notFound = fakeFetch(() =>
      jsonResponse(404, apiError("not_found_error", "model: claude-9")),
    );
    const billing = fakeFetch(() => jsonResponse(402, apiError("billing_error", "No credit")));

    expect(
      await failureOf(
        createAnthropicModelProvider(settings, notFound.fetchFunction).complete(request),
      ),
    ).toMatchObject({
      kind: "permanent",
      message: expect.stringContaining("Model claude-opus-5-5 is not available"),
    });
    expect(
      await failureOf(
        createAnthropicModelProvider(settings, billing.fetchFunction).complete(request),
      ),
    ).toMatchObject({ kind: "permanent", message: expect.stringContaining("billing") });
  });

  it("is transient when the API cannot be reached", async () => {
    const fetchFunction = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    const failure = await failureOf(
      createAnthropicModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "transient",
      message: "The Anthropic API is not reachable",
    });
  });
});
