import { z } from "zod";

export const contentSourceKinds = ["blog_post", "transcript"] as const;

// What a piece of content is drafted from: a published blog post, or the
// transcript of a talk or video.
export const contentSourceSchema = z.object({
  kind: z.enum(contentSourceKinds),
  title: z.string().trim().min(1).max(200),
  // Shorter than this is not enough for four pieces.
  body: z.string().trim().min(200).max(30_000),
  url: z.url({ protocol: /^https?$/ }).optional(),
  topic: z.string().trim().min(1).max(60).optional(),
});

export type ContentSource = z.infer<typeof contentSourceSchema>;
