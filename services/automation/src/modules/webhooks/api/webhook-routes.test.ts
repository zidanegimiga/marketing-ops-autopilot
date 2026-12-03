import Fastify, { type FastifyInstance, type InjectOptions } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import type {
  AcceptRun,
  AcceptRunOutcome,
  AcceptRunRequest,
} from "../../runs/application/accept-run.ts";
import {
  InvalidWorkflowInputError,
  UnknownWorkflowError,
} from "../../runs/application/run-errors.ts";
import { signatureHeaderName } from "../domain/webhook-signature.ts";
import { signedWebhookRequest, testSigningSecret } from "../testing/signed-webhook-request.ts";
import { registerWebhookRoutes } from "./webhook-routes.ts";

const now = new Date("2026-12-07T15:00:00.000Z");
const leadBody = JSON.stringify({ email: "jordan@example.com", zip: "80205" });
const validRequest = {
  workflow: "lead-follow-up",
  eventId: "form-submission-41",
  body: leadBody,
  signedAt: now,
};

describe("POST /webhooks/:workflow", () => {
  let server: FastifyInstance;
  let received: AcceptRunRequest[];
  let respondWith: () => Promise<AcceptRunOutcome>;

  beforeEach(() => {
    received = [];
    respondWith = async () => ({ runId: "run-1", status: "running", duplicate: false });
    const acceptRun: AcceptRun = async (request) => {
      received.push(request);
      return respondWith();
    };
    server = Fastify();
    registerWebhookRoutes(server, {
      acceptRun,
      signingSecret: testSigningSecret,
      clock: createFixedClock(now),
    });
    server.post("/elsewhere", async (request) => ({ received: request.body }));
  });

  afterEach(async () => {
    await server.close();
  });

  async function send(options: InjectOptions) {
    const response = await server.inject(options);
    return { statusCode: response.statusCode, body: response.json() };
  }

  describe("a correctly signed request", () => {
    it("is accepted with 202 and the run id", async () => {
      const response = await send(signedWebhookRequest(validRequest));

      expect(response).toEqual({
        statusCode: 202,
        body: { runId: "run-1", status: "running", duplicate: false },
      });
      expect(received).toEqual([
        {
          workflow: "lead-follow-up",
          triggerKey: "form-submission-41",
          input: { email: "jordan@example.com", zip: "80205" },
        },
      ]);
    });

    it("answers 200 with the earlier run for a duplicate event", async () => {
      respondWith = async () => ({ runId: "run-1", status: "succeeded", duplicate: true });

      const response = await send(signedWebhookRequest(validRequest));

      expect(response.statusCode).toBe(200);
      expect(response.body).toMatchObject({ duplicate: true, status: "succeeded" });
    });

    it("answers 404 for a workflow that is not registered", async () => {
      respondWith = async () => {
        throw new UnknownWorkflowError("weekly-report");
      };

      const response = await send(
        signedWebhookRequest({ ...validRequest, workflow: "weekly-report" }),
      );

      expect(response).toEqual({ statusCode: 404, body: { error: "unknown_workflow" } });
    });

    it("answers 404 for a workflow name that could never be registered", async () => {
      const response = await send(
        signedWebhookRequest({ ...validRequest, workflow: "Lead_Follow" }),
      );

      expect(response).toEqual({ statusCode: 404, body: { error: "unknown_workflow" } });
      expect(received).toEqual([]);
    });

    it("answers 422 with the problems when the body does not fit the workflow", async () => {
      respondWith = async () => {
        throw new InvalidWorkflowInputError("lead-follow-up", ["email: Invalid email address"]);
      };

      const response = await send(signedWebhookRequest(validRequest));

      expect(response).toEqual({
        statusCode: 422,
        body: { error: "invalid_input", problems: ["email: Invalid email address"] },
      });
    });

    it("answers 400 when the signed body is not JSON", async () => {
      const response = await send(signedWebhookRequest({ ...validRequest, body: "{not json" }));

      expect(response).toEqual({ statusCode: 400, body: { error: "invalid_json" } });
      expect(received).toEqual([]);
    });
  });

  describe("a request that cannot be trusted", () => {
    it("is rejected with 401 when the signature is missing", async () => {
      const request = signedWebhookRequest(validRequest);
      const headers = { ...(request.headers as Record<string, string>) };
      delete headers[signatureHeaderName];

      const response = await send({ ...request, headers });

      expect(response).toEqual({
        statusCode: 401,
        body: { error: "signature_rejected", reason: "missing" },
      });
    });

    it("is rejected with 401 when the body changed after signing", async () => {
      const request = signedWebhookRequest(validRequest);

      const response = await send({ ...request, payload: leadBody.replace("jordan", "mallory") });

      expect(response.body).toEqual({ error: "signature_rejected", reason: "mismatch" });
    });

    it("is rejected with 401 when signed with another secret", async () => {
      const response = await send(
        signedWebhookRequest({ ...validRequest, secret: "someone-elses-secret-0123456789abcd" }),
      );

      expect(response.body).toEqual({ error: "signature_rejected", reason: "mismatch" });
    });

    it("is rejected with 401 when the signature is too old", async () => {
      const response = await send(
        signedWebhookRequest({ ...validRequest, signedAt: new Date("2026-12-07T14:50:00.000Z") }),
      );

      expect(response.body).toEqual({ error: "signature_rejected", reason: "expired" });
    });

    it("is rejected with 400 when the event id is missing or unusable", async () => {
      const request = signedWebhookRequest(validRequest);
      const headers = { ...(request.headers as Record<string, string>) };
      headers["x-autopilot-event-id"] = "has spaces and / slashes";

      const response = await send({ ...request, headers });

      expect(response).toEqual({ statusCode: 400, body: { error: "invalid_event_id" } });
    });

    it("never reaches the use case", async () => {
      const request = signedWebhookRequest(validRequest);
      await send({ ...request, payload: leadBody.replace("jordan", "mallory") });

      expect(received).toEqual([]);
    });
  });

  it.each(["text/plain", "application/x-www-form-urlencoded"])(
    "refuses an unsigned %s body with 415 before it reaches the use case",
    async (contentType) => {
      const response = await server.inject({
        method: "POST",
        url: "/webhooks/lead-follow-up",
        headers: { "content-type": contentType, "x-autopilot-event-id": "form-submission-41" },
        payload: "email=mallory@example.com",
      });

      expect(response.statusCode).toBe(415);
      expect(received).toEqual([]);
    },
  );

  it("leaves JSON parsing on other routes unchanged", async () => {
    const response = await send({
      method: "POST",
      url: "/elsewhere",
      headers: { "content-type": "application/json" },
      payload: '{"plain":true}',
    });

    expect(response).toEqual({ statusCode: 200, body: { received: { plain: true } } });
  });
});
