import { describe, expect, it } from "vitest";
import { createModelProvider } from "./model-provider-registry.ts";

describe("model provider registry", () => {
  it("builds the Ollama adapter for the configured model", () => {
    const provider = createModelProvider(
      {
        adapter: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        model: "llama3.2:3b",
        timeoutMilliseconds: 30_000,
      },
      { fetch: async () => new Response() },
    );

    expect(provider).toMatchObject({ provider: "ollama", model: "llama3.2:3b" });
  });

  it("builds the Gemini adapter for the configured model", () => {
    const provider = createModelProvider(
      {
        adapter: "gemini",
        apiKey: "test-gemini-key",
        model: "gemini-3.5-flash-lite",
        timeoutMilliseconds: 30_000,
      },
      { fetch: async () => new Response() },
    );

    expect(provider).toMatchObject({ provider: "gemini", model: "gemini-3.5-flash-lite" });
  });

  it("builds the Groq adapter for the configured model", () => {
    const provider = createModelProvider(
      {
        adapter: "groq",
        apiKey: "test-groq-key",
        model: "openai/gpt-oss-20b",
        timeoutMilliseconds: 30_000,
      },
      { fetch: async () => new Response() },
    );

    expect(provider).toMatchObject({ provider: "groq", model: "openai/gpt-oss-20b" });
  });

  it("builds the Anthropic adapter for the configured model", () => {
    const provider = createModelProvider(
      {
        adapter: "anthropic",
        apiKey: "test-anthropic-key",
        model: "claude-opus-5-5",
        effort: "low",
        timeoutMilliseconds: 30_000,
      },
      { fetch: async () => new Response() },
    );

    expect(provider).toMatchObject({ provider: "anthropic", model: "claude-opus-5-5" });
  });
});
