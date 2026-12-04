import { describe, expect, it } from "vitest";
import { ConsoleApiError, UnauthorizedError } from "./console-api.ts";
import { createHttpConsoleApi } from "./http-console-api.ts";

const run = {
  id: "run-1",
  workflow: "lead-follow-up",
  triggerKey: "form-41",
  status: "dead_lettered",
  failedStep: "create-deal",
  failureReason: "Property 'lead_source' does not exist",
  minutesSaved: 0,
  startedAt: "2026-12-07T08:00:00.000Z",
  finishedAt: "2026-12-07T08:00:20.000Z",
};

function serviceAnswering(status: number, body: unknown) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof globalThis.fetch;
  return { api: createHttpConsoleApi({ token: "console-token", fetch }), calls };
}

describe("HTTP console API", () => {
  it("lists runs with the filters it was given, sending the token", async () => {
    const { api, calls } = serviceAnswering(200, { runs: [run], next: "cursor-2" });

    const page = await api.listRuns({ status: "dead_lettered", before: "cursor-1", limit: 25 });

    expect(page).toEqual({ runs: [run], next: "cursor-2" });
    expect(calls[0]?.url).toBe("/api/console/runs?status=dead_lettered&before=cursor-1&limit=25");
    expect(calls[0]?.init?.headers).toMatchObject({ authorization: "Bearer console-token" });
  });

  it("leaves out filters that are not set", async () => {
    const { api, calls } = serviceAnswering(200, { runs: [], next: null });

    await api.listRuns({ status: undefined });

    expect(calls[0]?.url).toBe("/api/console/runs");
  });

  it("posts a resend for the run", async () => {
    const { api, calls } = serviceAnswering(202, { runId: "run-1", status: "running" });

    await api.resendRun("run-1");

    expect(calls[0]).toMatchObject({
      url: "/api/console/runs/run-1/resend",
      init: { method: "POST" },
    });
  });

  it("turns a 401 into an UnauthorizedError", async () => {
    const { api } = serviceAnswering(401, { error: "unauthorized" });

    await expect(api.getSummary()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("carries the service's error code on other refusals", async () => {
    const { api } = serviceAnswering(409, { error: "not_dead_lettered" });

    await expect(api.resendRun("run-1")).rejects.toMatchObject({
      status: 409,
      code: "not_dead_lettered",
    });
  });

  it("refuses an answer in an unexpected shape", async () => {
    const { api } = serviceAnswering(200, { runs: [{ ...run, status: "paused" }], next: null });

    const error = await api.listRuns({}).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ConsoleApiError);
    expect(error).toMatchObject({ code: "unexpected_answer" });
  });
});
