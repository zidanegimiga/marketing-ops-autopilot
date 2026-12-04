import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { feedbackItemSchema } from "../modules/support/domain/feedback.ts";
import { verifyWebhookSignature } from "../modules/webhooks/domain/webhook-signature.ts";
import { needsCredentials } from "./n8n-workflow-file.ts";
import { findNode, readWorkflowFile, runCodeNodeOnItems } from "./testing/n8n-workflow-file.ts";

// The workflow file n8n exported, with its Code nodes run as n8n runs them on
// emails as the IMAP trigger gives them in its resolved format.
const workflow = readWorkflowFile("support-inbox.json");

const webhookSecret = "test-webhook-secret-0123456789abcdef";
const now = new Date("2026-12-07T10:00:00.000Z");
const env = { WEBHOOK_SIGNING_SECRET: webhookSecret };

const email = (overrides: Record<string, unknown> = {}) => ({
  json: {
    from: {
      value: [{ address: "daniel.kiprop@example.com", name: "Daniel Kiprop" }],
      text: "Daniel Kiprop <daniel.kiprop@example.com>",
    },
    subject: "Invoice question",
    text: [
      "Hello, my invoice still shows the KES 2,500 site visit fee.",
      "",
      "Can you check?",
      "",
      "On Fri, 4 Dec 2026 at 10:02, Halden Roofing & Exteriors",
      "<support@halden.example> wrote:",
      "> Thank you for booking the work.",
    ].join("\n"),
    date: "2026-12-07T09:30:00.000Z",
    messageId: "<CAF1k2@mail.example.com>",
    headers: {},
    attributes: { uid: 41 },
    ...overrides,
  },
});

const shape = (...emails: ReturnType<typeof email>[]) =>
  runCodeNodeOnItems(workflow, "Shape the email", emails, { env });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the support inbox workflow in n8n", () => {
  it("turns an email into feedback the service accepts, signed for it", async () => {
    const shaped = await shape(email());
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
    expect(signed?.eventId).toMatch(/^email-[0-9a-f]{40}$/);
    expect(feedbackItemSchema.parse(JSON.parse(String(signed?.body)))).toEqual({
      kind: "support_email",
      source: "email",
      customer: { name: "Daniel Kiprop", email: "daniel.kiprop@example.com" },
      subject: "Invoice question",
      text: "Hello, my invoice still shows the KES 2,500 site visit fee.\n\nCan you check?",
      receivedAt: "2026-12-07T09:30:00.000Z",
    });
  });

  it("gives the same email the same event id, and another email another", async () => {
    const [first, again, other] = await shape(
      email(),
      email({ attributes: { uid: 42 } }),
      email({ messageId: "<other@mail.example.com>" }),
    );

    expect(again?.eventId).toBe(first?.eventId);
    expect(other?.eventId).not.toBe(first?.eventId);
  });

  it("reads the HTML when there is no plain text and leaves out quoted lines", async () => {
    const [shaped] = await shape(
      email({
        text: undefined,
        html: "<p>The gutter fell off&nbsp;again.</p><p>Please call me.</p><blockquote>&gt; old</blockquote>",
      }),
    );

    expect(shaped?.feedback).toMatchObject({ text: "The gutter fell off again.\nPlease call me." });
  });

  it("skips automatic mail and emails with nothing written", async () => {
    const shaped = await shape(
      email({ headers: { "auto-submitted": "auto-replied" } }),
      email({ text: "> only the quoted message" }),
      email({ headers: { "auto-submitted": "no" }, messageId: "<kept@mail.example.com>" }),
    );

    expect(shaped).toHaveLength(1);
  });

  it("leaves out a sender address the service would refuse, and keeps the email", async () => {
    const [shaped] = await shape(
      email({
        from: { value: [{ address: "undisclosed-recipients", name: "" }] },
        date: "not a date",
      }),
    );

    expect(feedbackItemSchema.parse(shaped?.feedback)).toMatchObject({
      customer: {},
      receivedAt: now.toISOString(),
    });
  });

  it("marks emails as read, signs with the environment secret and retries the service", async () => {
    expect(findNode(workflow, "New support email").parameters).toMatchObject({
      mailbox: "INBOX",
      postProcessAction: "read",
      format: "resolved",
    });
    expect(findNode(workflow, "Send to the automation service")).toMatchObject({
      parameters: { url: "={{ $env.AUTOMATION_SERVICE_URL }}/webhooks/triage-feedback" },
      retryOnFail: true,
      maxTries: 3,
    });
    await expect(
      runCodeNodeOnItems(workflow, "Sign for the service", [], { env: {} }),
    ).rejects.toThrow("WEBHOOK_SIGNING_SECRET");
  });

  it("names the mailbox credential without holding it, so the import leaves it unpublished", () => {
    expect(findNode(workflow, "New support email").credentials).toEqual({
      imap: { id: "supportInboxImap", name: "Support inbox" },
    });
    expect(needsCredentials(JSON.stringify(workflow))).toBe(true);
    expect(JSON.stringify(workflow)).not.toMatch(/[0-9a-f]{32,}|password/i);
  });
});
