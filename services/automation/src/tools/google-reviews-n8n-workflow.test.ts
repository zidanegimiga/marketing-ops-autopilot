import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { feedbackItemSchema } from "../modules/support/domain/feedback.ts";
import { verifyWebhookSignature } from "../modules/webhooks/domain/webhook-signature.ts";
import { needsCredentials } from "./n8n-workflow-file.ts";
import { findNode, readWorkflowFile, runCodeNodeOnItems } from "./testing/n8n-workflow-file.ts";

// The workflow file n8n exported, with its Code nodes run on a reviews list
// shaped like the Google Business Profile API's answer.
const workflow = readWorkflowFile("google-reviews.json");

const webhookSecret = "test-webhook-secret-0123456789abcdef";
const now = new Date("2026-12-07T10:00:00.000Z");
const env = { WEBHOOK_SIGNING_SECRET: webhookSecret };

const review = (overrides: Record<string, unknown> = {}) => ({
  name: "accounts/101/locations/202/reviews/AbFvOqk3",
  reviewId: "AbFvOqk3",
  reviewer: { displayName: "Grace Wambui", isAnonymous: false },
  starRating: "TWO",
  comment: "The ceiling is wet again two months after the repair.",
  createTime: "2026-12-07T08:00:00.000Z",
  updateTime: "2026-12-07T08:00:00.000Z",
  ...overrides,
});

const shape = (reviews: unknown[]) =>
  runCodeNodeOnItems(workflow, "Shape new reviews", [{ json: { reviews } }], { env });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the Google reviews workflow in n8n", () => {
  it("turns a new review into feedback the service accepts, signed for it", async () => {
    const shaped = await shape([review({ reviewReplyUrl: "https://g.example/review/AbFvOqk3" })]);
    const [signed] = await runCodeNodeOnItems(
      workflow,
      "Sign for the service",
      shaped.map((json) => ({ json })),
      { env },
    );

    expect(
      verifyWebhookSignature({
        header: String(signed?.signature),
        eventId: String(signed?.eventId),
        rawBody: Buffer.from(String(signed?.body)),
        secret: webhookSecret,
        now,
        toleranceSeconds: 300,
      }),
    ).toEqual({ accepted: true });
    expect(signed?.eventId).toMatch(/^google-review-[0-9a-f]{40}$/);
    expect(feedbackItemSchema.parse(JSON.parse(String(signed?.body)))).toEqual({
      kind: "review",
      source: "google",
      customer: { name: "Grace Wambui" },
      rating: 2,
      text: "The ceiling is wet again two months after the repair.",
      receivedAt: "2026-12-07T08:00:00.000Z",
      reference: "https://g.example/review/AbFvOqk3",
    });
  });

  it("sends reviews from the last three days only, each with its own event id", async () => {
    const shaped = await shape([
      review(),
      review({ reviewId: "Second", createTime: "2026-12-04T10:00:00.000Z" }),
      review({ reviewId: "TooOld", createTime: "2026-12-04T09:59:59.000Z" }),
    ]);

    expect(shaped).toHaveLength(2);
    expect(shaped[0]?.eventId).not.toBe(shaped[1]?.eventId);
    expect(await shape([review({ updateTime: "2026-12-07T09:00:00.000Z" })])).toEqual([shaped[0]]);
  });

  it("keeps a rating without words and hides an anonymous reviewer's name", async () => {
    const [shaped] = await shape([
      review({
        comment: undefined,
        starRating: "ONE",
        reviewer: { displayName: "A Google user", isAnonymous: true },
      }),
    ]);

    expect(feedbackItemSchema.parse(shaped?.feedback)).toMatchObject({
      customer: {},
      rating: 1,
      text: "Rated 1 star with no written review.",
    });
  });

  it("skips reviews with neither words nor a rating, and an answer with no reviews", async () => {
    expect(await shape([review({ comment: " ", starRating: "STAR_RATING_UNSPECIFIED" })])).toEqual(
      [],
    );
    expect(
      await runCodeNodeOnItems(workflow, "Shape new reviews", [{ json: {} }], { env }),
    ).toEqual([]);
  });

  it("asks Google every 15 minutes for the latest reviews of the configured location", () => {
    expect(findNode(workflow, "Every 15 minutes").parameters).toEqual({
      rule: { interval: [{ field: "minutes", minutesInterval: 15 }] },
    });
    expect(findNode(workflow, "List the latest reviews").parameters).toMatchObject({
      url: "=https://mybusiness.googleapis.com/v4/{{ $env.GOOGLE_BUSINESS_LOCATION }}/reviews",
      queryParameters: {
        parameters: [
          { name: "pageSize", value: "50" },
          { name: "orderBy", value: "updateTime desc" },
        ],
      },
    });
    expect(findNode(workflow, "Send to the automation service").parameters.url).toBe(
      "={{ $env.AUTOMATION_SERVICE_URL }}/webhooks/triage-feedback",
    );
  });

  it("names the Google credential without holding it, so the import leaves it unpublished", () => {
    expect(findNode(workflow, "List the latest reviews").credentials).toEqual({
      googleOAuth2Api: { id: "haldenGoogleAuth", name: "Google Business Profile" },
    });
    expect(needsCredentials(JSON.stringify(workflow))).toBe(true);
    expect(JSON.stringify(workflow)).not.toMatch(/[0-9a-f]{32,}|client_secret|refresh_token/i);
  });
});
