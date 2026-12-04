import { permanentFailure } from "../../runs/domain/step-failure.ts";

// Documents are what gets stored and searched; a query is what is searched
// for. Some models embed the two differently.
export type EmbeddingUse = "document" | "query";

// Turns text into vectors whose distance follows meaning. One port for every
// vendor, like ModelProvider.
export interface Embedder {
  readonly provider: string;
  readonly model: string;
  embed(texts: readonly string[], use: EmbeddingUse): Promise<number[][]>;
}

// The size the knowledge base stores. Every adapter answers in this size.
export const embeddingDimensions = 768;

// Adapters call this on every answer, so a model of another size fails with
// a clear message instead of being stored.
export function checkEmbeddings(
  vectors: readonly (readonly number[])[],
  expectedCount: number,
  model: string,
): number[][] {
  if (vectors.length !== expectedCount) {
    throw permanentFailure(
      `${model} answered ${vectors.length} embeddings for ${expectedCount} texts`,
    );
  }
  const wrongSize = vectors.find((vector) => vector.length !== embeddingDimensions);
  if (wrongSize !== undefined) {
    throw permanentFailure(
      `${model} gives ${wrongSize.length} dimensions; the knowledge base stores ${embeddingDimensions}. Choose a ${embeddingDimensions}-dimension embedding model`,
    );
  }
  return vectors.map((vector) => [...vector]);
}
