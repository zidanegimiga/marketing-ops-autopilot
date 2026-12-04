import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import {
  checkEmbeddings,
  type Embedder,
  type EmbeddingUse,
  embeddingDimensions,
} from "../../application/embedder.ts";

export interface GeminiEmbedderSettings {
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMilliseconds: number;
}

const baseUrl = "https://generativelanguage.googleapis.com/v1beta";

const batchResponseSchema = z.object({
  embeddings: z.array(z.object({ values: z.array(z.number()) })),
});

const errorBodySchema = z.object({ error: z.object({ message: z.string() }) });

// gemini-embedding-2 takes the task in the text rather than in a field. The
// title is part of the text the knowledge base sends, so it is "none" here.
const taskFormats: Readonly<Record<EmbeddingUse, (text: string) => string>> = {
  document: (text) => `title: none | text: ${text}`,
  query: (text) => `task: search result | query: ${text}`,
};

// Talks to Gemini's batchEmbedContents, all texts in one request, cut to the
// size the knowledge base stores. The key travels in a header.
export function createGeminiEmbedder(
  settings: GeminiEmbedderSettings,
  fetchFunction: typeof fetch,
): Embedder {
  const model = `models/${settings.model}`;
  const url = `${baseUrl}/${model}:batchEmbedContents`;

  return {
    provider: "gemini",
    model: settings.model,
    async embed(texts, use) {
      const body = {
        requests: texts.map((text) => ({
          model,
          content: { parts: [{ text: taskFormats[use](text) }] },
          embedContentConfig: { outputDimensionality: embeddingDimensions },
        })),
      };
      let response: Response;
      try {
        response = await fetchFunction(url, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": settings.apiKey },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(settings.timeoutMilliseconds),
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "TimeoutError") {
          throw transientFailure(
            `Gemini did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
            error,
          );
        }
        throw transientFailure("Gemini is not reachable", error);
      }
      if (!response.ok) {
        throw await describeHttpFailure(response, settings.model);
      }
      const parsed = batchResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw permanentFailure("Gemini sent embeddings in an unexpected shape");
      }
      return checkEmbeddings(
        parsed.data.embeddings.map((embedding) => embedding.values),
        texts.length,
        settings.model,
      );
    },
  };
}

async function describeHttpFailure(response: Response, model: string): Promise<Error> {
  const parsedBody = errorBodySchema.safeParse(await response.json().catch(() => undefined));
  const detail = parsedBody.success ? parsedBody.data.error.message : response.statusText;
  if (response.status === 401 || response.status === 403) {
    return permanentFailure(
      `Gemini refused the API key (${response.status}). Check GEMINI_API_KEY`,
    );
  }
  if (response.status === 404) {
    return permanentFailure(`Embedding model ${model} is not available in Gemini: ${detail}`);
  }
  const message = `Gemini answered ${response.status}: ${detail}`;
  return response.status === 429 || response.status >= 500
    ? transientFailure(message)
    : permanentFailure(message);
}
