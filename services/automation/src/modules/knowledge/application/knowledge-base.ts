import type { Clock } from "../../../shared/clock.ts";
import type { Embedder } from "../../models/application/embedder.ts";
import { chunkText } from "../domain/chunk-text.ts";
import type { KnowledgeDocument, KnowledgeKind } from "../domain/knowledge-document.ts";
import type { KnowledgeMatch, KnowledgeRepository } from "./knowledge-repository.ts";

export interface KnowledgeBase {
  // Chunks, embeds and saves each document, replacing what was there.
  add(documents: readonly KnowledgeDocument[]): Promise<{ documents: number; chunks: number }>;
  search(
    query: string,
    options: { readonly kinds: readonly KnowledgeKind[]; readonly limit: number },
  ): Promise<KnowledgeMatch[]>;
}

export interface KnowledgeBaseDependencies {
  readonly repository: KnowledgeRepository;
  readonly embedder: Embedder;
  readonly clock: Clock;
}

// Chunks per embedding request, so one call never carries a whole archive.
const embedBatchSize = 32;

export function createKnowledgeBase({
  repository,
  embedder,
  clock,
}: KnowledgeBaseDependencies): KnowledgeBase {
  return {
    async add(documents) {
      let chunkCount = 0;
      for (const document of documents) {
        // The title goes in front of every chunk, so a chunk from the middle
        // of a long text still carries its subject.
        const chunks = chunkText(document.body).map((chunk) => `${document.title}\n\n${chunk}`);
        const embeddings: number[][] = [];
        for (let start = 0; start < chunks.length; start += embedBatchSize) {
          embeddings.push(
            ...(await embedder.embed(chunks.slice(start, start + embedBatchSize), "document")),
          );
        }
        await repository.save(
          document,
          embedder.model,
          chunks.map((content, index) => ({ content, embedding: embeddings[index] ?? [] })),
          clock.now(),
        );
        chunkCount += chunks.length;
      }
      return { documents: documents.length, chunks: chunkCount };
    },

    async search(query, { kinds, limit }) {
      const [embedding] = await embedder.embed([query], "query");
      if (embedding === undefined) {
        return [];
      }
      return repository.search(embedding, { embeddingModel: embedder.model, kinds, limit });
    },
  };
}
