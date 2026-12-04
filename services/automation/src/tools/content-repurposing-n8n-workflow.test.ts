import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contentSourceSchema } from "../modules/content/domain/content-source.ts";
import { verifyWebhookSignature } from "../modules/webhooks/domain/webhook-signature.ts";
import { type PublishedBlogPost, prepareBlogPostRequest } from "./blog-post-request.ts";
import {
  findNode,
  type Item,
  readWorkflowFile,
  runCodeNode as runWorkflowCode,
} from "./testing/n8n-workflow-file.ts";

// The workflow file n8n exported, with its Code nodes run as n8n runs them.
const workflow = readWorkflowFile("content-repurposing.json");

const formSecret = "test-form-secret-0123456789abcdef";
const webhookSecret = "test-webhook-secret-0123456789abcdef";
const now = new Date("2026-12-07T15:00:00.000Z");
const environment = { FORM_SIGNING_SECRET: formSecret, WEBHOOK_SIGNING_SECRET: webhookSecret };

const paragraph =
  "Gutters that are too narrow overflow in the first heavy storm of the long rains, and the water runs down the wall.";

const post: PublishedBlogPost = {
  postId: "gutter-sizing",
  title: "Sizing gutters for the long rains",
  url: "https://halden.example/blog/gutter-sizing",
  html: `<h2>Why size matters</h2>\n<p>${paragraph}</p>\n<p>Most homes need 125&nbsp;mm gutters &amp; one downpipe for every <strong>10 metres</strong>.<br>We check both.</p>\n<ul><li>Measure the roof</li><li>Count the valleys</li></ul>`,
  topic: "  ",
};

function runCodeNode(
  name: string,
  input: Item,
  options: { env?: Record<string, string>; rawBody?: string } = {},
) {
  return runWorkflowCode(workflow, name, input, {
    env: options.env ?? environment,
    ...(options.rawBody === undefined ? {} : { rawBody: options.rawBody }),
  });
}

function publish(published: unknown, secret = formSecret) {
  const request = prepareBlogPostRequest({
    url: "http://127.0.0.1:5678/webhook/blog-published",
    post: published as PublishedBlogPost,
    secret,
    now,
  });
  return runCodeNode(
    "Check the website signature",
    { json: { headers: request.headers, body: JSON.parse(request.body) } },
    { rawBody: request.body },
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the content repurposing workflow in n8n", () => {
  it("turns a signed post into a source the service accepts", async () => {
    const checked = await publish(post);
    const shaped = await runCodeNode("Shape the source", { json: checked });
    const signed = await runCodeNode("Sign for the service", { json: shaped });

    const verdict = verifyWebhookSignature({
      header: String(signed.signature),
      eventId: String(signed.eventId),
      rawBody: Buffer.from(String(signed.body)),
      secret: webhookSecret,
      now,
      toleranceSeconds: 300,
    });
    expect(verdict).toEqual({ accepted: true });
    expect(signed.eventId).toBe("blog-post-gutter-sizing");
    expect(contentSourceSchema.parse(JSON.parse(String(signed.body)))).toEqual({
      kind: "blog_post",
      title: "Sizing gutters for the long rains",
      url: "https://halden.example/blog/gutter-sizing",
      body: [
        "Why size matters",
        paragraph,
        "Most homes need 125 mm gutters & one downpipe for every 10 metres. We check both.",
        "- Measure the roof",
        "- Count the valleys",
      ].join("\n\n"),
    });
  });

  it.each([
    [
      "signed with another secret",
      () => publish(post, "another-secret-0123456789abcdefgh"),
      "wrong_signature",
    ],
    [
      "without a usable post id",
      () => publish({ ...post, postId: "not an id!" }),
      "missing_post_id",
    ],
  ])("refuses a post %s", async (_case, send, reason) => {
    await expect(send()).resolves.toEqual({ accepted: false, reason, post: null });
  });

  it("answers 400 for a missing post id and 401 for a bad signature", () => {
    expect(findNode(workflow, "Refuse the post").parameters.options).toEqual({
      responseCode: "={{ $json.reason === 'missing_post_id' ? 400 : 401 }}",
    });
  });

  it("stops when a secret is missing instead of signing with nothing", async () => {
    await expect(
      runCodeNode("Sign for the service", { json: { eventId: "e", source: {} } }, { env: {} }),
    ).rejects.toThrow("WEBHOOK_SIGNING_SECRET");
    await expect(
      runCodeNode("Check the website signature", { json: { headers: {}, body: {} } }, { env: {} }),
    ).rejects.toThrow("FORM_SIGNING_SECRET");
  });

  it("listens on blog-published and posts to the repurpose-content webhook", () => {
    expect(findNode(workflow, "Blog post published").parameters).toMatchObject({
      httpMethod: "POST",
      path: "blog-published",
      options: { rawBody: true },
    });
    expect(findNode(workflow, "Send to the automation service").parameters.url).toBe(
      "={{ $env.AUTOMATION_SERVICE_URL }}/webhooks/repurpose-content",
    );
  });

  it("holds no credentials or secret values, only the names of the variables", () => {
    const contents = JSON.stringify(workflow);

    expect(workflow.nodes.filter((candidate) => candidate.credentials !== undefined)).toEqual([]);
    expect(contents).not.toMatch(/[0-9a-f]{32,}/);
  });
});
