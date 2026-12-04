import { type PreparedFormRequest, signedWebsiteRequest } from "./website-form-request.ts";

// What the website sends when a post is published: its id, title, address,
// the post's HTML and, when the author set one, its topic.
export interface PublishedBlogPost {
  readonly postId: string;
  readonly title: string;
  readonly url?: string;
  readonly html: string;
  readonly topic?: string;
}

export function prepareBlogPostRequest(options: {
  readonly url: string;
  readonly post: PublishedBlogPost;
  readonly secret: string;
  readonly now: Date;
}): PreparedFormRequest {
  return signedWebsiteRequest(
    options.url,
    JSON.stringify(options.post),
    options.secret,
    options.now,
  );
}

// The sample posts hold plain paragraphs; the website sends HTML.
export function paragraphsToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "")
    .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
    .join("\n");
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
