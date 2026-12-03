import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import type { CompletionRequest } from "../../application/model-provider.ts";
import { createOllamaModelProvider } from "./ollama-model-provider.ts";

const settings = {
  baseUrl: "http://127.0.0.1:11434",
  model: "qwen2.5:7b",
  timeoutMilliseconds: 30_000,
};

const request: CompletionRequest = {
  messages: [
    { role: "system", content: "Extract the contact." },
    { role: "user", content: "Dana, 80211" },
  ],
  responseSchema: { type: "object", properties: { name: { type: "string" } } },
  temperature: 0,
};

interface RecordedCall {
  readonly url: string;
  readonly body: Record<string, unknown>;
  readonly hasSignal: boolean;
}

function fakeFetch(answer: () => Response | Promise<Response>) {
  const calls: RecordedCall[] = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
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

const chatAnswer = {
  model: "qwen2.5:7b",
  message: { role: "assistant", content: '{"name":"Dana"}' },
  prompt_eval_count: 41,
  eval_count: 9,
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

describe("Ollama model provider", () => {
  it("posts the chat request with the schema as the format", async () => {
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse(200, chatAnswer));

    await createOllamaModelProvider(settings, fetchFunction).complete(request);

    expect(calls).toEqual([
      {
        url: "http://127.0.0.1:11434/api/chat",
        body: {
          model: "qwen2.5:7b",
          messages: request.messages,
          stream: false,
          format: request.responseSchema,
          options: { temperature: 0 },
        },
        hasSignal: true,
      },
    ]);
  });

  it("returns the text, the model and the token counts", async () => {
    const { fetchFunction } = fakeFetch(() => jsonResponse(200, chatAnswer));

    const completion = await createOllamaModelProvider(settings, fetchFunction).complete(request);

    expect(completion).toEqual({
      text: '{"name":"Dana"}',
      model: "qwen2.5:7b",
      inputTokens: 41,
      outputTokens: 9,
    });
  });

  it("leaves out the format for plain text requests", async () => {
    const { fetchFunction, calls } = fakeFetch(() => jsonResponse(200, chatAnswer));
    const { responseSchema: _unused, ...plainRequest } = request;

    await createOllamaModelProvider(settings, fetchFunction).complete(plainRequest);

    expect(calls[0]?.body).not.toHaveProperty("format");
  });

  it("names the pull command when the model is missing", async () => {
    const { fetchFunction } = fakeFetch(() =>
      jsonResponse(404, { error: "model 'qwen2.5:7b' not found" }),
    );

    const failure = await failureOf(
      createOllamaModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure.kind).toBe("permanent");
    expect(failure.message).toBe(
      "Model qwen2.5:7b is not available in Ollama. Pull it with: ollama pull qwen2.5:7b",
    );
  });

  it.each([
    [500, "transient"],
    [503, "transient"],
    [429, "transient"],
    [400, "permanent"],
  ])("treats status %i as %s", async (status, kind) => {
    const { fetchFunction } = fakeFetch(() => jsonResponse(status, { error: "something failed" }));

    const failure = await failureOf(
      createOllamaModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure.kind).toBe(kind);
    expect(failure.message).toBe(`Ollama answered ${status}: something failed`);
  });

  it("treats a refused connection as transient", async () => {
    const { fetchFunction } = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });

    const failure = await failureOf(
      createOllamaModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "transient",
      message: "Ollama is not reachable at http://127.0.0.1:11434",
    });
  });

  it("treats a timeout as transient", async () => {
    const { fetchFunction } = fakeFetch(() => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });

    const failure = await failureOf(
      createOllamaModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "transient",
      message: "Ollama did not answer within 30 seconds",
    });
  });

  it("refuses an answer in an unexpected shape", async () => {
    const { fetchFunction } = fakeFetch(() => jsonResponse(200, { done: true }));

    const failure = await failureOf(
      createOllamaModelProvider(settings, fetchFunction).complete(request),
    );

    expect(failure).toMatchObject({
      kind: "permanent",
      message: "Ollama sent an answer in an unexpected shape",
    });
  });
});
