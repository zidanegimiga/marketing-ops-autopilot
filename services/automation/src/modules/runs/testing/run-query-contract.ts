import { beforeEach, describe, expect, it } from "vitest";
import type { NewRun, RunRepository } from "../application/run-repository.ts";

const unknownRunId = "00000000-0000-4000-8000-000000000000";

// The console's queries, shared by every RunRepository adapter.
export function describeRunQueryContract(
  adapterName: string,
  createEmptyRepository: () => Promise<RunRepository>,
): void {
  describe(`${adapterName} run queries`, () => {
    let repository: RunRepository;

    beforeEach(async () => {
      repository = await createEmptyRepository();
    });

    async function start(triggerKey: string, startedAt: string, workflow = "lead-follow-up") {
      const newRun: NewRun = { workflow, triggerKey, input: {}, startedAt: new Date(startedAt) };
      return (await repository.startRun(newRun)).run.id;
    }

    async function deadLetter(runId: string) {
      await repository.moveToDeadLetters(runId, {
        failedStep: "create-deal",
        reason: "bad field",
        finishedAt: new Date("2026-12-07T15:00:00.000Z"),
      });
    }

    describe("listing runs", () => {
      it("lists newest first and pages without gaps or repeats", async () => {
        const ids = [];
        for (const minute of [10, 11, 12, 13, 14]) {
          ids.push(await start(`form-${minute}`, `2026-12-07T15:${minute}:00.000Z`));
        }
        const newestFirst = [...ids].reverse();

        const first = await repository.listRuns({ limit: 2 });
        const second = await repository.listRuns({ limit: 2, before: first.next ?? undefined });
        const third = await repository.listRuns({ limit: 2, before: second.next ?? undefined });

        expect([...first.runs, ...second.runs, ...third.runs].map((run) => run.id)).toEqual(
          newestFirst,
        );
        expect(first.next).toEqual({
          startedAt: new Date("2026-12-07T15:13:00.000Z"),
          id: newestFirst[1],
        });
        expect(third.next).toBeNull();
      });

      it("breaks a tie in start time by id, so paging still sees every run", async () => {
        const startedAt = "2026-12-07T15:00:00.000Z";
        const ids = [
          await start("a", startedAt),
          await start("b", startedAt),
          await start("c", startedAt),
        ];

        const first = await repository.listRuns({ limit: 1 });
        const rest = await repository.listRuns({ limit: 5, before: first.next ?? undefined });

        const seen = [...first.runs, ...rest.runs].map((run) => run.id);
        expect([...seen].sort()).toEqual([...ids].sort());
        expect(seen).toEqual([...ids].sort().reverse());
      });

      it("filters by status and workflow", async () => {
        const failedLead = await start("form-1", "2026-12-07T15:00:00.000Z");
        await start("form-2", "2026-12-07T15:01:00.000Z");
        const failedReport = await start("week-49", "2026-12-07T15:02:00.000Z", "weekly-report");
        await deadLetter(failedLead);
        await deadLetter(failedReport);

        const deadLeads = await repository.listRuns({
          status: "dead_lettered",
          workflow: "lead-follow-up",
          limit: 10,
        });

        expect(deadLeads.runs.map((run) => run.id)).toEqual([failedLead]);
        expect(deadLeads.next).toBeNull();
      });
    });

    describe("listing steps", () => {
      it("lists steps in the order they first ran, keeping failures and retries in place", async () => {
        const runId = await start("form-1", "2026-12-07T15:00:00.000Z");
        const step = (name: string) => ({ runId, name, idempotencyKey: `${runId}:${name}` });
        await repository.recordStepSucceeded({
          ...step("read-enquiry"),
          output: { urgent: true },
          attempts: 1,
        });
        await repository.recordStepFailed({
          ...step("create-deal"),
          attempts: 1,
          error: "timed out",
        });
        await repository.recordStepSucceeded({ ...step("enrich"), output: null, attempts: 1 });
        await repository.recordStepFailed({
          ...step("create-deal"),
          attempts: 3,
          error: "bad field",
        });

        const steps = await repository.listSteps(runId);

        expect(steps.map(({ name }) => name)).toEqual(["read-enquiry", "create-deal", "enrich"]);
        expect(steps[1]).toMatchObject({ status: "failed", attempts: 3, lastError: "bad field" });
        expect(steps[0]).toMatchObject({ status: "succeeded", output: { urgent: true } });
      });

      it.each([unknownRunId, "run-404"])(
        "lists no steps for a run it does not hold: '%s'",
        async (runId) => {
          await expect(repository.listSteps(runId)).resolves.toEqual([]);
        },
      );
    });

    describe("summarizing", () => {
      const since = new Date("2026-12-07T00:00:00.000Z");

      it("counts runs since the given time by workflow and status, and the minutes saved", async () => {
        const lastWeek = await start("form-0", "2026-12-06T23:59:59.000Z");
        const lead = await start("form-1", "2026-12-07T08:00:00.000Z");
        const failedLead = await start("form-2", "2026-12-07T09:00:00.000Z");
        await start("form-3", "2026-12-07T10:00:00.000Z");
        const report = await start("week-49", "2026-12-07T07:00:00.000Z", "weekly-report");
        // Started last week but succeeded this week: its minutes count now.
        await repository.markSucceeded(lastWeek, 25, new Date("2026-12-07T08:30:00.000Z"));
        await repository.markSucceeded(lead, 25, new Date("2026-12-07T08:01:00.000Z"));
        await repository.markSucceeded(report, 90, new Date("2026-12-07T07:05:00.000Z"));
        await deadLetter(failedLead);

        await expect(repository.summarize(since)).resolves.toEqual({
          minutesSaved: 140,
          workflows: [
            { workflow: "lead-follow-up", running: 1, succeeded: 1, deadLettered: 1 },
            { workflow: "weekly-report", running: 0, succeeded: 1, deadLettered: 0 },
          ],
          deadLetters: 1,
        });
      });

      it("counts every dead letter, however old", async () => {
        const old = await start("form-0", "2026-11-01T08:00:00.000Z");
        await deadLetter(old);

        await expect(repository.summarize(since)).resolves.toEqual({
          minutesSaved: 0,
          workflows: [],
          deadLetters: 1,
        });
      });
    });
  });
}
