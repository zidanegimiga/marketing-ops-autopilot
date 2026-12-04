import { describe, expect, it } from "vitest";
import { embeddingDimensions } from "../../application/embedder.ts";
import { createGeminiEmbedder } from "./gemini-embedder.ts";

const vector = () => Array.from({ length: embeddingDimensions }, () => 0.01);

function geminiAnswering(status: number, body: unknown) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
    });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  const embedder = createGeminiEmbedder(
    { apiKey: "test-gemini-key", model: "gemini-embedding-2", timeoutMilliseconds: 30_000 },
    fetchFunction,
  );
  return { embedder, calls };
}

describe("Gemini embedder", () => {
  it("embeds every text in one batch at the stored size, with the task in the text", async () => {
    const { embedder, calls } = geminiAnswering(200, {
      embeddings: [{ values: vector() }, { values: vector() }],
    });

    await expect(embedder.embed(["Gutter guards", "Roof paint"], "document")).resolves.toHaveLength(
      2,
    );

    expect(calls[0]).toEqual({
      url: "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:batchEmbedContents",
      headers: { "content-type": "application/json", "x-goog-api-key": "test-gemini-key" },
      body: {
        requests: [
          {
            model: "models/gemini-embedding-2",
            content: { parts: [{ text: "title: none | text: Gutter guards" }] },
            embedContentConfig: { outputDimensionality: 768 },
          },
          {
            model: "models/gemini-embedding-2",
            content: { parts: [{ text: "title: none | text: Roof paint" }] },
            embedContentConfig: { outputDimensionality: 768 },
          },
        ],
      },
    });
  });

  it("words a query as a search", async () => {
    const { embedder, calls } = geminiAnswering(200, { embeddings: [{ values: vector() }] });

    await embedder.embed(["leaking valley"], "query");

    expect(calls[0]?.body).toMatchObject({
      requests: [{ content: { parts: [{ text: "task: search result | query: leaking valley" }] } }],
    });
  });

  it.each([
    [403, "permanent", "Gemini refused the API key (403). Check GEMINI_API_KEY"],
    [404, "permanent", "Embedding model gemini-embedding-2 is not available in Gemini: not found"],
    [429, "transient", "Gemini answered 429: not found"],
  ])("explains an answer of %i", async (status, kind, message) => {
    const { embedder } = geminiAnswering(status, { error: { message: "not found" } });

    await expect(embedder.embed(["x"], "query")).rejects.toMatchObject({ kind, message });
  });
});
