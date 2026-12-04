import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leadSubmissionSchema } from "../modules/leads/application/lead-follow-up-workflow.ts";
import { verifyWebhookSignature } from "../modules/webhooks/domain/webhook-signature.ts";
import { prepareWebsiteFormRequest } from "./website-form-request.ts";

// The n8n workflow is a file n8n exported. Its Code nodes are run here with
// the same inputs n8n gives them, so the signatures they make and check are
// tested against the service's own code.
interface WorkflowNode {
  readonly name: string;
  readonly type: string;
  readonly parameters: Record<string, unknown>;
  readonly credentials?: unknown;
}

const workflow: { nodes: WorkflowNode[]; connections: Record<string, unknown> } = JSON.parse(
  readFileSync(new URL("../../../../workflows/lead-follow-up.json", import.meta.url), "utf8"),
);

const formSecret = "test-form-secret-0123456789abcdef";
const webhookSecret = "test-webhook-secret-0123456789abcdef";
const now = new Date("2026-12-07T15:00:00.000Z");
const environment = { FORM_SIGNING_SECRET: formSecret, WEBHOOK_SIGNING_SECRET: webhookSecret };

type Item = { json: Record<string, unknown> };

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

function node(name: string): WorkflowNode {
  const found = workflow.nodes.find((candidate) => candidate.name === name);
  if (found === undefined) {
    throw new Error(`The workflow has no node named "${name}"`);
  }
  return found;
}

async function runCodeNode(
  name: string,
  input: Item,
  options: { env?: Record<string, string>; rawBody?: string } = {},
): Promise<Item["json"]> {
  const run = new AsyncFunction("$input", "$env", "require", String(node(name).parameters.jsCode));
  const context = {
    helpers: { getBinaryDataBuffer: async () => Buffer.from(options.rawBody ?? "") },
  };
  const output: Item[] = await run.call(
    context,
    { first: () => input },
    options.env ?? environment,
    createRequire(import.meta.url),
  );
  return output[0]?.json ?? {};
}

// What the Webhook node hands on: the headers, the parsed body and, with the
// Raw Body option, the exact bytes.
function webhookItem(headers: Record<string, string>, body: string): Item {
  return { json: { headers, body: JSON.parse(body) } };
}

function submit(fields: Record<string, unknown>, secret = formSecret, signedAt = now) {
  const request = prepareWebsiteFormRequest({
    url: "http://127.0.0.1:5678/webhook/lead-form",
    fields,
    submissionId: "sub-41",
    secret,
    now: signedAt,
  });
  return runCodeNode("Check the form signature", webhookItem(request.headers, request.body), {
    rawBody: request.body,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the lead follow-up workflow in n8n", () => {
  it("turns a signed form into a lead the service accepts", async () => {
    const checked = await submit({
      name: "Joseph Kamau",
      email: "",
      phone: "0700 000 613",
      area: "Industrial Area",
      message: "Roof panels leak along the ridge.",
      utm_source: "Google",
    });
    const shaped = await runCodeNode("Shape the lead", { json: checked });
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
    expect(signed.eventId).toBe("website-form-sub-41");
    expect(leadSubmissionSchema.parse(JSON.parse(String(signed.body)))).toEqual({
      source: "google_ads",
      name: "Joseph Kamau",
      phone: "0700 000 613",
      area: "Industrial Area",
      message: "Roof panels leak along the ridge.",
    });
  });

  it("treats a form without a campaign as the website's own", async () => {
    const checked = await submit({ message: "Gutters overflowing in Runda" });

    const shaped = await runCodeNode("Shape the lead", { json: checked });

    expect(shaped.lead).toEqual({
      source: "website_form",
      message: "Gutters overflowing in Runda",
    });
  });

  it.each([
    [
      "signed with another secret",
      () => submit({ message: "Hi" }, "another-secret-0123456789abcdefgh"),
      "wrong_signature",
    ],
    [
      "signed six minutes ago",
      () => submit({ message: "Hi" }, formSecret, new Date(now.getTime() - 360_000)),
      "expired_signature",
    ],
  ])("refuses a form %s", async (_case, send, reason) => {
    await expect(send()).resolves.toEqual({ accepted: false, reason, form: null });
  });

  it("refuses a form without a signature or without a usable submission id", async () => {
    const unsigned = await runCodeNode(
      "Check the form signature",
      webhookItem({}, '{"submissionId":"sub-41","message":"Hi"}'),
      { rawBody: '{"submissionId":"sub-41","message":"Hi"}' },
    );
    const request = prepareWebsiteFormRequest({
      url: "http://127.0.0.1:5678/webhook/lead-form",
      fields: { message: "Hi" },
      submissionId: "not an id!",
      secret: formSecret,
      now,
    });
    const badId = await runCodeNode(
      "Check the form signature",
      webhookItem(request.headers, request.body),
      { rawBody: request.body },
    );

    expect(unsigned.reason).toBe("missing_signature");
    expect(badId.reason).toBe("missing_submission_id");
  });

  it("stops when a secret is missing instead of signing with nothing", async () => {
    await expect(
      runCodeNode("Sign for the service", { json: { eventId: "e", lead: {} } }, { env: {} }),
    ).rejects.toThrow("WEBHOOK_SIGNING_SECRET");
    await expect(
      runCodeNode("Check the form signature", webhookItem({}, "{}"), { env: {} }),
    ).rejects.toThrow("FORM_SIGNING_SECRET");
  });

  it("posts to the service's lead follow-up webhook at the configured address", () => {
    expect(node("Send to the automation service").parameters.url).toBe(
      "={{ $env.AUTOMATION_SERVICE_URL }}/webhooks/lead-follow-up",
    );
    expect(node("Website form").parameters).toMatchObject({
      httpMethod: "POST",
      path: "lead-form",
      options: { rawBody: true },
    });
  });

  it("holds no credentials or secret values, only the names of the variables", () => {
    const contents = JSON.stringify(workflow);

    expect(workflow.nodes.filter((candidate) => candidate.credentials !== undefined)).toEqual([]);
    expect(contents).not.toMatch(/[0-9a-f]{32,}/);
    expect(contents).not.toContain(formSecret);
  });
});
