import { describe, expect, it } from "vitest";
import { z } from "zod";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import { createGenerateStructured } from "../../application/generate-structured.ts";
import type { CompletionRequest } from "../../application/model-provider.ts";
import { createGroqModelProvider } from "./groq-model-provider.ts";

const settings = {
  apiKey: "test-groq-key",
  model: "openai/gpt-oss-20b",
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
    properties: { name: { type: "string" } },
  },
  temperature: 0,
};

interface RecordedCall {
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly body: Record<string, unknown>;
  readonly hasSignal: boolean;
}

function fakeFetch(...answers: Array<() => Response>) {
  const calls: RecordedCall[] = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
      hasSignal: init?.signal instanceof AbortSignal,
    });
    const answer = answers[Math.min(calls.length, answers.length) - 1];
    if (answer === undefined) {
      throw new Error("No answer scripted");
    }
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

const completionAnswer = (content: string, finishReason = "stop") => ({
  id: "chatcmpl-1",
  object: "chat.completion",
  model: "openai/gpt-oss-20b",
  choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: finishReason }],
  usage: { prompt_tokens: 52, completion_tokens: 8, total_tokens: 60 },
});

const outsideSchema = {
  error: {
    message: "Generated JSON does not match the expected schema. Please adjust your prompt.",
    type: "invalid_request_error",
    code: "json_validate_failed",
    failed_generation: '{"name":7}',
  },
};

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

describe("Groq model provider", () => {
  it("sends the conversation and the schema in the OpenAI shape, not strict", async () => {
    const { fetchFunction, calls } = fakeFetch(() =>
      jsonResponse(200, completionAnswer('{"name":"Wanjiru"}')),
    );

    await createGroqModelProvider(settings, fetchFunction).complete(request);

    expect(calls).toEqual([
      {
        url: "https://api.groq.com/openai/v1/chat/completions",
        headers: { "content-type": "application/json", authorization: "Bearer test-groq-key" },
        body: {
          model: "openai/gpt-oss-20b",
          messages: [
            { role: "system", content: "Extract the contact." },
            { role: "user", content: "Wanjiru, 00800" },
          ],
          temperature: 0,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "answer",
              schema: { type: "object", properties: { name: { type: "string" } } },
              strict: false,
            },
          },
        },
        hasSignal: true,
      },
    ]);
  });

  it("asks for plain text when there is no schema", async () => {
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse(200, completionAnswer("Hello")));

    await createGroqModelProvider(settings, fetchFunction).complete({
      messages: [{ role: "user", content: "Say hello" }],
      temperature: 0.2,
    });

    expect(calls[0]?.body).toEqual({
      model: "openai/gpt-oss-20b",
      messages: [{ role: "user", content: "Say hello" }],
      temperature: 0.2,
    });
  });

  it("returns the text, the model and the token counts", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(200, completionAnswer('{"name":"Wanjiru"}')),
    );

    expect(await createGroqModelProvider(settings, fetchFunction).complete(request)).toEqual({
      text: '{"name":"Wanjiru"}',
      model: "openai/gpt-oss-20b",
      inputTokens: 52,
      outputTokens: 8,
    });
  });

  it("returns an answer outside the schema as an answer, so the check asks once more", async () => {
    const { fetchFunction, calls } = fakeFetch(
      () => jsonResponse(400, outsideSchema),
      () => jsonResponse(200, completionAnswer('{"name":"Wanjiru"}')),
    );
    const generateStructured = createGenerateStructured(
      createGroqModelProvider(settings, fetchFunction),
    );

    const result = await generateStructured({
      system: "Extract the contact.",
      prompt: "Wanjiru, 00800",
      schema: z.object({ name: z.string() }),
    });

    expect(result).toMatchObject({ value: { name: "Wanjiru" }, attempts: 2 });
    const retry = calls[1]?.body.messages as Array<{ role: string; content: string }>;
    expect(retry[2]).toEqual({ role: "assistant", content: '{"name":7}' });
    expect(retry[3]?.content).toContain("name: Invalid input: expected string");
  });

  it("treats a schema miss without the failed text as an empty answer", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(400, {
        error: { message: "Generated JSON does not match the expected schema." },
      }),
    );

    expect(await createGroqModelProvider(settings, fetchFunction).complete(request)).toEqual({
      text: "",
      model: "openai/gpt-oss-20b",
    });
  });

  it.each([
    [429, "transient"],
    [498, "transient"],
    [500, "transient"],
    [503, "transient"],
    [400, "permanent"],
    [413, "permanent"],
  ] as const)("treats status %i as %s", async (status, kind) => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(status, { error: { message: "something happened", type: "x" } }),
    );

    const failure = await failureOf(
      createGroqModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({ kind, message: `Groq answered ${status}: something happened` });
  });

  it.each([401, 403])("reports a rejected key on %i without repeating it", async (status) => {
    const { fetchFunction } = fakeFetch(() => jsonResponse(status, { error: { message: "bad" } }));

    const failure = await failureOf(
      createGroqModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure.kind).toBe("permanent");
    expect(failure.message).toContain("Check GROQ_API_KEY");
    expect(failure.message).not.toContain(settings.apiKey);
  });

  it("names the model when Groq does not know it", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(404, { error: { message: "The model `gpt-9` does not exist" } }),
    );

    const failure = await failureOf(
      createGroqModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "permanent",
      message: expect.stringContaining("Model openai/gpt-oss-20b is not available in Groq"),
    });
  });

  it("fails for good when the answer was cut off at the length limit", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(200, completionAnswer('{"name":"Wan', "length")),
    );

    const failure = await failureOf(
      createGroqModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "permanent",
      message: "Groq cut the answer off at its length limit",
    });
  });

  it("is transient when Groq cannot be reached", async () => {
    const fetchFunction = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    const failure = await failureOf(
      createGroqModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({ kind: "transient", message: "Groq is not reachable" });
  });
});
