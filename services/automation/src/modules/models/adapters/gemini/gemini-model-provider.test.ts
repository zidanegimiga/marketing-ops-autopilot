import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import type { CompletionRequest } from "../../application/model-provider.ts";
import { createGeminiModelProvider } from "./gemini-model-provider.ts";

const settings = {
  apiKey: "test-gemini-key",
  model: "gemini-3.5-flash-lite",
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

function fakeFetch(answer: () => Response | Promise<Response>) {
  const calls: RecordedCall[] = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
      hasSignal: init?.signal instanceof AbortSignal,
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

const generateAnswer = {
  candidates: [{ content: { parts: [{ text: '{"name":"Wanjiru"}' }] }, finishReason: "STOP" }],
  usageMetadata: { promptTokenCount: 52, candidatesTokenCount: 8 },
  modelVersion: "gemini-3.5-flash-lite-001",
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

describe("Gemini model provider", () => {
  it("sends the system prompt, the conversation and the schema", async () => {
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse(200, generateAnswer));

    await createGeminiModelProvider(settings, fetchFunction).complete(request);

    expect(calls).toEqual([
      {
        url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
        headers: { "content-type": "application/json", "x-goog-api-key": "test-gemini-key" },
        body: {
          systemInstruction: { parts: [{ text: "Extract the contact." }] },
          contents: [{ role: "user", parts: [{ text: "Wanjiru, 00800" }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseJsonSchema: { type: "object", properties: { name: { type: "string" } } },
          },
        },
        hasSignal: true,
      },
    ]);
  });

  it("sends earlier answers back with the model role", async () => {
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse(200, generateAnswer));

    await createGeminiModelProvider(settings, fetchFunction).complete({
      messages: [
        { role: "user", content: "first" },
        { role: "assistant", content: "not json" },
        { role: "user", content: "try again" },
      ],
      temperature: 0,
    });

    expect(calls[0]?.body).toEqual({
      contents: [
        { role: "user", parts: [{ text: "first" }] },
        { role: "model", parts: [{ text: "not json" }] },
        { role: "user", parts: [{ text: "try again" }] },
      ],
      generationConfig: { temperature: 0 },
    });
  });

  it("returns the text, the model version and the token counts", async () => {
    const { fetchFunction } = fakeFetch(() => jsonResponse(200, generateAnswer));

    const completion = await createGeminiModelProvider(settings, fetchFunction).complete(request);

    expect(completion).toEqual({
      text: '{"name":"Wanjiru"}',
      model: "gemini-3.5-flash-lite-001",
      inputTokens: 52,
      outputTokens: 8,
    });
  });

  it("joins an answer split across several parts", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(200, {
        candidates: [{ content: { parts: [{ text: '{"name":' }, { text: '"Wanjiru"}' }] } }],
      }),
    );

    const completion = await createGeminiModelProvider(settings, fetchFunction).complete(request);

    expect(completion).toEqual({ text: '{"name":"Wanjiru"}', model: "gemini-3.5-flash-lite" });
  });

  it.each([
    [429, "transient"],
    [500, "transient"],
    [503, "transient"],
    [400, "permanent"],
  ] as const)("treats status %i as %s", async (status, kind) => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(status, { error: { message: "something happened" } }),
    );

    const failure = await failureOf(
      createGeminiModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind,
      message: `Gemini answered ${status}: something happened`,
    });
  });

  it.each([401, 403])("reports a rejected key on %i without repeating it", async (status) => {
    const { fetchFunction } = fakeFetch(() => jsonResponse(status, { error: { message: "bad" } }));

    const failure = await failureOf(
      createGeminiModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure.kind).toBe("permanent");
    expect(failure.message).toContain("Check GEMINI_API_KEY");
    expect(failure.message).not.toContain(settings.apiKey);
  });

  it("names the model when Gemini does not know it", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(404, { error: { message: "models/gemini-9 is not found" } }),
    );

    const failure = await failureOf(
      createGeminiModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "permanent",
      message: expect.stringContaining("Model gemini-3.5-flash-lite is not available in Gemini"),
    });
  });

  it("treats a refusal as permanent", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(200, { candidates: [{ finishReason: "SAFETY" }] }),
    );

    const failure = await failureOf(
      createGeminiModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "permanent",
      message: "Gemini declined to answer (SAFETY)",
    });
  });

  it("treats an answer in the wrong shape as permanent", async () => {
    const { fetchFunction } = fakeFetch(() => jsonResponse(200, { candidates: [] }));

    const failure = await failureOf(
      createGeminiModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({ kind: "permanent" });
  });

  it("treats a network error as transient", async () => {
    const { fetchFunction } = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });

    const failure = await failureOf(
      createGeminiModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({ kind: "transient", message: "Gemini is not reachable" });
  });

  it("treats a timeout as transient", async () => {
    const { fetchFunction } = fakeFetch(() => {
      throw new DOMException("The operation timed out", "TimeoutError");
    });

    const failure = await failureOf(
      createGeminiModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "transient",
      message: "Gemini did not answer within 30 seconds",
    });
  });
});
