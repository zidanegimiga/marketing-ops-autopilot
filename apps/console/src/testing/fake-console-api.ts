import type { ConsoleApi, Run, RunDetail, Step, WeekSummary } from "../api/console-api.ts";
import { ConsoleApiError } from "../api/console-api.ts";

export interface FakeRun extends Run {
  readonly input?: unknown;
  readonly steps?: readonly Step[];
}

// Answers like the service from runs held in memory, newest first, and
// records what was asked of it.
export function createFakeConsoleApi(
  initialRuns: readonly FakeRun[] = [],
  summary: Partial<WeekSummary> = {},
) {
  const runs = new Map(initialRuns.map((run) => [run.id, run]));
  const resent: string[] = [];
  const listRequests: Array<Parameters<ConsoleApi["listRuns"]>[0]> = [];
  let failWith: Error | undefined;

  const api: ConsoleApi = {
    async listRuns(request) {
      listRequests.push(request);
      if (failWith !== undefined) {
        throw failWith;
      }
      const limit = request.limit ?? 50;
      const matching = [...runs.values()]
        .filter((run) => request.status === undefined || run.status === request.status)
        .filter((run) => request.workflow === undefined || run.workflow === request.workflow)
        .sort((first, second) => second.startedAt.localeCompare(first.startedAt));
      const start = request.before === undefined ? 0 : Number(request.before);
      const page = matching.slice(start, start + limit);
      return {
        runs: page.map(({ input: _input, steps: _steps, ...run }) => run),
        next: start + limit < matching.length ? String(start + limit) : null,
      };
    },
    async getRun(runId) {
      if (failWith !== undefined) {
        throw failWith;
      }
      const found = runs.get(runId);
      if (found === undefined) {
        throw new ConsoleApiError(404, "run_not_found");
      }
      const { input = {}, steps = [], ...run } = found;
      return { run: { ...run, input }, steps: [...steps] } satisfies RunDetail;
    },
    async resendRun(runId) {
      const found = runs.get(runId);
      if (found?.status !== "dead_lettered") {
        throw new ConsoleApiError(409, "not_dead_lettered");
      }
      resent.push(runId);
      runs.set(runId, { ...found, status: "running", failedStep: null, failureReason: null });
    },
    async getSummary() {
      if (failWith !== undefined) {
        throw failWith;
      }
      return {
        weekStartsAt: "2026-12-06T21:00:00.000Z",
        timeZone: "Africa/Nairobi",
        minutesSaved: 0,
        workflows: [],
        deadLetters: [...runs.values()].filter((run) => run.status === "dead_lettered").length,
        ...summary,
      };
    },
  };

  return {
    api,
    resent,
    listRequests,
    // Changes a run, as if it moved on in the service.
    update(runId: string, changes: Partial<FakeRun>) {
      const found = runs.get(runId);
      if (found !== undefined) {
        runs.set(runId, { ...found, ...changes });
      }
    },
    failEveryReadWith(error: Error | undefined) {
      failWith = error;
    },
  };
}

export function sampleRun(overrides: Partial<FakeRun> = {}): FakeRun {
  return {
    id: "run-1",
    workflow: "lead-follow-up",
    triggerKey: "form-41",
    status: "succeeded",
    failedStep: null,
    failureReason: null,
    minutesSaved: 25,
    startedAt: "2026-12-07T08:00:00.000Z",
    finishedAt: "2026-12-07T08:00:20.000Z",
    ...overrides,
  };
}
