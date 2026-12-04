import { describe, expect, it } from "vitest";
import { embeddingDimensions } from "../../application/embedder.ts";
import { createOllamaEmbedder } from "./ollama-embedder.ts";

const vector = (size = embeddingDimensions) => Array.from({ length: size }, () => 0.01);

function ollamaAnswering(status: number, body: unknown, model = "nomic-embed-text") {
  const calls: Array<{ url: string; body: { model: string; input: string[] } }> = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  const embedder = createOllamaEmbedder(
    { baseUrl: "http://127.0.0.1:11434", model, timeoutMilliseconds: 30_000 },
    fetchFunction,
  );
  return { embedder, calls };
}

describe("Ollama embedder", () => {
  it("embeds every text in one request, with the task prefix the model expects", async () => {
    const { embedder, calls } = ollamaAnswering(200, { embeddings: [vector(), vector()] });

    await expect(embedder.embed(["Gutter guards", "Roof paint"], "document")).resolves.toHaveLength(
      2,
    );
    await embedder.embed(["leaking valley"], "query").catch(() => undefined);

    expect(calls[0]).toEqual({
      url: "http://127.0.0.1:11434/api/embed",
      body: {
        model: "nomic-embed-text",
        input: ["search_document: Gutter guards", "search_document: Roof paint"],
        truncate: true,
      },
    });
    expect(calls[1]?.body.input).toEqual(["search_query: leaking valley"]);
  });

  it("finds the prefixes for a tagged model name and sends other models the text alone", async () => {
    const tagged = ollamaAnswering(200, { embeddings: [vector()] }, "nomic-embed-text:v1.5");
    const other = ollamaAnswering(200, { embeddings: [vector()] }, "embeddinggemma");

    await tagged.embedder.embed(["Roof paint"], "query");
    await other.embedder.embed(["Roof paint"], "query");

    expect(tagged.calls[0]?.body.input).toEqual(["search_query: Roof paint"]);
    expect(other.calls[0]?.body.input).toEqual(["Roof paint"]);
  });

  it("names the pull command when the model is missing", async () => {
    const { embedder } = ollamaAnswering(404, { error: 'model "nomic-embed-text" not found' });

    await expect(embedder.embed(["x"], "query")).rejects.toMatchObject({
      kind: "permanent",
      message:
        "Model nomic-embed-text is not available in Ollama. Pull it with: ollama pull nomic-embed-text",
    });
  });

  it("refuses for good a model of another size", async () => {
    const { embedder } = ollamaAnswering(200, { embeddings: [vector(384)] }, "all-minilm");

    await expect(embedder.embed(["x"], "query")).rejects.toMatchObject({
      kind: "permanent",
      message: expect.stringContaining("all-minilm gives 384 dimensions"),
    });
  });

  it("refuses an answer in an unexpected shape", async () => {
    const { embedder } = ollamaAnswering(200, { embedding: vector() });

    await expect(embedder.embed(["x"], "query")).rejects.toThrow(
      "Ollama sent embeddings in an unexpected shape",
    );
  });
});
