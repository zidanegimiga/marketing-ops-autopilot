import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { paragraphsToHtml, prepareBlogPostRequest } from "./blog-post-request.ts";
import { formSignatureHeaderName } from "./website-form-request.ts";

const secret = "test-form-secret-0123456789abcdef";

describe("prepareBlogPostRequest", () => {
  it("signs the post the way the website signs its forms", () => {
    const prepared = prepareBlogPostRequest({
      url: "http://127.0.0.1:5678/webhook/blog-published",
      post: { postId: "gutter-sizing", title: "Gutter sizes", html: "<p>Text</p>" },
      secret,
      now: new Date("2026-12-07T15:00:00.000Z"),
    });
    const expected = createHmac("sha256", secret)
      .update(`1796655600.${prepared.body}`)
      .digest("hex");

    expect(JSON.parse(prepared.body)).toEqual({
      postId: "gutter-sizing",
      title: "Gutter sizes",
      html: "<p>Text</p>",
    });
    expect(prepared.headers[formSignatureHeaderName]).toBe(`t=1796655600,v1=${expected}`);
  });

  it("turns plain paragraphs into escaped HTML paragraphs", () => {
    expect(paragraphsToHtml("Gutters & downpipes.\n\n\nSize <125 mm> fits most.\n")).toBe(
      "<p>Gutters &amp; downpipes.</p>\n<p>Size &lt;125 mm&gt; fits most.</p>",
    );
  });
});
