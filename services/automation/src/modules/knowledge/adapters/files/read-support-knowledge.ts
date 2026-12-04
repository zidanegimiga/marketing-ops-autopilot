import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { KnowledgeDocument } from "../../domain/knowledge-document.ts";

const supportDocumentsSchema = z
  .array(
    z.object({
      id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "is lowercase words joined by hyphens"),
      kind: z.enum(["policy", "faq", "past_reply"]),
      topic: z.string().min(1),
      title: z.string().min(1),
      body: z.string().min(1),
    }),
  )
  .refine((documents) => new Set(documents.map(({ id }) => id)).size === documents.length, {
    error: "has two documents with the same id",
  });

// Policies, FAQs and past replies from a JSON file, as knowledge base documents.
export async function readSupportKnowledge(path: string): Promise<KnowledgeDocument[]> {
  const parsed = supportDocumentsSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!parsed.success) {
    const problem = parsed.error.issues[0];
    throw new Error(`${path}: ${problem?.path.join(".") ?? ""} ${problem?.message ?? ""}`.trim());
  }
  return parsed.data.map(({ id, kind, topic, title, body }) => ({
    id,
    kind,
    title,
    body,
    metadata: { topic },
  }));
}
