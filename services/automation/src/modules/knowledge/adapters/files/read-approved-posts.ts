import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { KnowledgeDocument } from "../../domain/knowledge-document.ts";

const approvedPostsSchema = z
  .array(
    z.object({
      id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "is lowercase words joined by hyphens"),
      channel: z.enum(["linkedin", "newsletter", "email"]),
      topic: z.string().min(1),
      approvedOn: z.iso.date(),
      title: z.string().min(1),
      body: z.string().min(1),
    }),
  )
  .refine((posts) => new Set(posts.map((post) => post.id)).size === posts.length, {
    error: "has two posts with the same id",
  });

// Past approved pieces from a JSON file, as knowledge base documents.
export async function readApprovedPosts(path: string): Promise<KnowledgeDocument[]> {
  const parsed = approvedPostsSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!parsed.success) {
    const problem = parsed.error.issues[0];
    throw new Error(`${path}: ${problem?.path.join(".") ?? ""} ${problem?.message ?? ""}`.trim());
  }
  return parsed.data.map((post) => ({
    id: post.id,
    kind: "approved_post",
    title: post.title,
    body: post.body,
    metadata: { channel: post.channel, topic: post.topic, approvedOn: post.approvedOn },
  }));
}
