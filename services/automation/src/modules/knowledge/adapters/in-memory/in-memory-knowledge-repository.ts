import type {
  EmbeddedChunk,
  KnowledgeMatch,
  KnowledgeRepository,
} from "../../application/knowledge-repository.ts";
import type { KnowledgeDocument } from "../../domain/knowledge-document.ts";

interface Entry {
  readonly document: KnowledgeDocument;
  readonly embeddingModel: string;
  readonly chunks: readonly EmbeddedChunk[];
}

// Compares the query with every chunk, as the Postgres adapter does. Used by
// tests and by the retrieval evaluation.
export function createInMemoryKnowledgeRepository(): KnowledgeRepository {
  const entries = new Map<string, Entry>();
  return {
    async save(document, embeddingModel, chunks) {
      entries.set(document.id, { document, embeddingModel, chunks });
    },
    async search(embedding, { embeddingModel, kinds, limit }) {
      const matches: KnowledgeMatch[] = [];
      for (const entry of entries.values()) {
        if (entry.embeddingModel !== embeddingModel || !kinds.includes(entry.document.kind)) {
          continue;
        }
        const best = entry.chunks
          .map((chunk) => ({
            chunk: chunk.content,
            distance: cosineDistance(embedding, chunk.embedding),
          }))
          .sort((first, second) => first.distance - second.distance)[0];
        if (best !== undefined) {
          matches.push({ document: entry.document, ...best });
        }
      }
      return matches.sort((first, second) => first.distance - second.distance).slice(0, limit);
    },
  };
}

export function cosineDistance(first: readonly number[], second: readonly number[]): number {
  let dot = 0;
  let firstLength = 0;
  let secondLength = 0;
  first.forEach((value, index) => {
    const other = second[index] ?? 0;
    dot += value * other;
    firstLength += value * value;
    secondLength += other * other;
  });
  return 1 - dot / Math.sqrt(firstLength * secondLength);
}
