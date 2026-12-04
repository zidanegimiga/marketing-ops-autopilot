import { describe, expect, it } from "vitest";
import { createEmbedder } from "./embedder-registry.ts";

describe("embedder registry", () => {
  it.each([
    [
      {
        adapter: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        model: "nomic-embed-text",
        timeoutMilliseconds: 120_000,
      } as const,
      "ollama",
      "nomic-embed-text",
    ],
    [
      {
        adapter: "gemini",
        apiKey: "test-gemini-key",
        model: "gemini-embedding-2",
        timeoutMilliseconds: 120_000,
      } as const,
      "gemini",
      "gemini-embedding-2",
    ],
    [{ adapter: "hashing" } as const, "hashing", "hashing-768"],
  ])("builds the adapter named in the configuration", (configuration, provider, model) => {
    const embedder = createEmbedder(configuration, { fetch });

    expect({ provider: embedder.provider, model: embedder.model }).toEqual({ provider, model });
  });
});
