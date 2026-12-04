import { z } from "zod";
import { permanentFailure } from "../../../runs/domain/step-failure.ts";
import { checkEmbeddings, type Embedder, type EmbeddingUse } from "../../application/embedder.ts";
import { describeHttpFailure, type OllamaSettings, post } from "./ollama-http.ts";

const embedResponseSchema = z.object({ embeddings: z.array(z.array(z.number())) });

type TaskPrefixes = Readonly<Record<EmbeddingUse, string>>;

// Some embedding models are trained to be told what a text is for. Keyed by
// the model's name without its tag; a model not listed gets no prefix.
const taskPrefixes: Readonly<Record<string, TaskPrefixes>> = {
  "nomic-embed-text": { document: "search_document: ", query: "search_query: " },
};

// Talks to Ollama's /api/embed endpoint, all texts in one request.
export function createOllamaEmbedder(
  settings: OllamaSettings,
  fetchFunction: typeof fetch,
): Embedder {
  const embedUrl = new URL("/api/embed", settings.baseUrl).toString();
  const prefixes = taskPrefixes[settings.model.split(":")[0] ?? ""];

  return {
    provider: "ollama",
    model: settings.model,
    async embed(texts, use) {
      const input = texts.map((text) => `${prefixes?.[use] ?? ""}${text}`);
      const response = await post(
        embedUrl,
        { model: settings.model, input, truncate: true },
        settings,
        fetchFunction,
      );
      if (!response.ok) {
        throw await describeHttpFailure(response, settings.model);
      }
      const parsed = embedResponseSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw permanentFailure("Ollama sent embeddings in an unexpected shape");
      }
      return checkEmbeddings(parsed.data.embeddings, texts.length, settings.model);
    },
  };
}
