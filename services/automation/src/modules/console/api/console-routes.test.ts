import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createInMemoryRunRepository } from "../../runs/adapters/in-memory/in-memory-run-repository.ts";
import type { ResendRun } from "../../runs/application/resend-run.ts";
import { RunNotFoundError, RunNotResendableError } from "../../runs/application/run-errors.ts";
import type { RunRepository } from "../../runs/application/run-repository.ts";
import { createSequentialRunIds } from "../../runs/testing/run-test-doubles.ts";
import { registerConsoleRoutes } from "./console-routes.ts";

const token = "test-console-token-0123456789abcdef";
// Thursday 10 December 2026, 14:00 in Nairobi.
const now = new Date("2026-12-10T11:00:00.000Z");
const authorized = { authorization: `Bearer ${token}` };

describe("console routes", () => {
  let server: FastifyInstance;
  let repository: RunRepository;
  let resent: string[];
  let resendRun: ResendRun;

  beforeEach(() => {
    repository = createInMemoryRunRepository({ createRunId: createSequentialRunIds() });
    resent = [];
    resendRun = async (runId) => {
      resent.push(runId);
      return { runId, status: "running" };
    };
    server = Fastify();
    registerConsoleRoutes(server, {
      token,
      repository,
      resendRun: (runId) => resendRun(runId),
      clock: createFixedClock(now),
      timeZone: "Africa/Nairobi",
    });
  });

  afterEach(async () => {
    await server.close();
  });

  async function get(url: string) {
    const response = await server.inject({ method: "GET", url, headers: authorized });
    return { statusCode: response.statusCode, body: response.json() };
  }

  async function startRun(triggerKey: string, startedAt: string) {
    const { run } = await repository.startRun({
      workflow: "lead-follow-up",
      triggerKey,
      input: { message: "Storm damage in South B" },
      startedAt: new Date(startedAt),
    });
    return run.id;
  }

  describe("access", () => {
    it.each([
      ["GET", "/api/console/runs"],
      ["GET", "/api/console/runs/run-1"],
      ["POST", "/api/console/runs/run-1/resend"],
      ["GET", "/api/console/summary"],
    ] as const)("refuses %s %s without the token", async (method, url) => {
      const response = await server.inject({
        method,
        url,
        headers: { authorization: "Bearer wrong-token" },
      });

      expect(response.statusCode).toBe(401);
      expect(response.headers["www-authenticate"]).toBe("Bearer");
      expect(response.json()).toEqual({ error: "unauthorized" });
      expect(resent).toEqual([]);
    });
  });

  describe("GET /api/console/runs", () => {
    it("lists runs newest first without their input, with a cursor for the next page", async () => {
      await startRun("form-1", "2026-12-10T08:00:00.000Z");
      await startRun("form-2", "2026-12-10T09:00:00.000Z");

      const first = await get("/api/console/runs?limit=1");
      const second = await get(`/api/console/runs?limit=1&before=${first.body.next}`);

      expect(first.body.runs).toEqual([
        {
          id: "run-2",
          workflow: "lead-follow-up",
          triggerKey: "form-2",
          status: "running",
          failedStep: null,
          failureReason: null,
          minutesSaved: 0,
          startedAt: "2026-12-10T09:00:00.000Z",
          finishedAt: null,
        },
      ]);
      expect(typeof first.body.next).toBe("string");
      expect(second.body).toEqual({ runs: [expect.objectContaining({ id: "run-1" })], next: null });
    });

    it("filters by status", async () => {
      const failed = await startRun("form-1", "2026-12-10T08:00:00.000Z");
      await startRun("form-2", "2026-12-10T09:00:00.000Z");
      await repository.moveToDeadLetters(failed, {
        failedStep: "create-deal",
        reason: "Property 'lead_source' does not exist",
        finishedAt: now,
      });

      const { body } = await get("/api/console/runs?status=dead_lettered");

      expect(body.runs).toEqual([
        expect.objectContaining({
          id: failed,
          failedStep: "create-deal",
          failureReason: "Property 'lead_source' does not exist",
        }),
      ]);
    });

    it.each([
      "status=broken",
      "limit=0",
      "limit=201",
      "workflow=Lead%20Follow%20Up",
      "before=not-a-cursor",
    ])("refuses the query %s", async (query) => {
      expect(await get(`/api/console/runs?${query}`)).toEqual({
        statusCode: 400,
        body: { error: "invalid_query" },
      });
    });
  });

  describe("GET /api/console/runs/:id", () => {
    it("shows the run with its input and every step", async () => {
      const runId = await startRun("form-1", "2026-12-10T08:00:00.000Z");
      await repository.recordStepSucceeded({
        runId,
        name: "read-enquiry",
        idempotencyKey: `${runId}:read-enquiry`,
        output: { urgent: true },
        attempts: 1,
      });
      await repository.recordStepFailed({
        runId,
        name: "create-deal",
        idempotencyKey: `${runId}:create-deal`,
        attempts: 3,
        error: "HubSpot did not answer",
      });

      const { statusCode, body } = await get(`/api/console/runs/${runId}`);

      expect(statusCode).toBe(200);
      expect(body.run).toMatchObject({ id: runId, input: { message: "Storm damage in South B" } });
      expect(body.steps).toEqual([
        {
          name: "read-enquiry",
          status: "succeeded",
          attempts: 1,
          lastError: null,
          output: { urgent: true },
        },
        {
          name: "create-deal",
          status: "failed",
          attempts: 3,
          lastError: "HubSpot did not answer",
          output: null,
        },
      ]);
    });

    it("answers 404 for a run it does not hold", async () => {
      expect(await get("/api/console/runs/run-404")).toEqual({
        statusCode: 404,
        body: { error: "run_not_found" },
      });
    });
  });

  describe("POST /api/console/runs/:id/resend", () => {
    async function resend(runId: string) {
      const response = await server.inject({
        method: "POST",
        url: `/api/console/runs/${runId}/resend`,
        headers: authorized,
      });
      return { statusCode: response.statusCode, body: response.json() };
    }

    it("accepts the resend and answers before it runs", async () => {
      expect(await resend("run-1")).toEqual({
        statusCode: 202,
        body: { runId: "run-1", status: "running" },
      });
      expect(resent).toEqual(["run-1"]);
    });

    it("answers 409 for a run that is not dead-lettered", async () => {
      resendRun = async (runId) => {
        throw new RunNotResendableError(runId, "succeeded");
      };

      expect(await resend("run-1")).toEqual({
        statusCode: 409,
        body: { error: "not_dead_lettered" },
      });
    });

    it("answers 404 for a run it does not hold", async () => {
      resendRun = async (runId) => {
        throw new RunNotFoundError(runId);
      };

      expect(await resend("run-404")).toEqual({
        statusCode: 404,
        body: { error: "run_not_found" },
      });
    });
  });

  describe("GET /api/console/summary", () => {
    it("summarizes the week since Monday midnight in Nairobi", async () => {
      // Sunday night in Nairobi: last week.
      await startRun("form-0", "2026-12-06T20:59:00.000Z");
      const lead = await startRun("form-1", "2026-12-07T05:00:00.000Z");
      await repository.markSucceeded(lead, 25, new Date("2026-12-07T05:01:00.000Z"));

      expect(await get("/api/console/summary")).toEqual({
        statusCode: 200,
        body: {
          weekStartsAt: "2026-12-06T21:00:00.000Z",
          timeZone: "Africa/Nairobi",
          minutesSaved: 25,
          workflows: [{ workflow: "lead-follow-up", running: 0, succeeded: 1, deadLettered: 0 }],
          deadLetters: 0,
        },
      });
    });
  });
});
