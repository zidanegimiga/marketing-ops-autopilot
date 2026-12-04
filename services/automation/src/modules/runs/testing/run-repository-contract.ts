import { beforeEach, describe, expect, it } from "vitest";
import { RunNotFoundError } from "../application/run-errors.ts";
import type { NewRun, RunRepository } from "../application/run-repository.ts";

const unknownRunId = "00000000-0000-4000-8000-000000000000";

// Behaviour every RunRepository adapter must share. Each adapter's test file
// calls this with a factory that returns an empty repository.
export function describeRunRepositoryContract(
  adapterName: string,
  createEmptyRepository: () => Promise<RunRepository>,
): void {
  describe(`${adapterName} run repository`, () => {
    let repository: RunRepository;

    const newLead: NewRun = {
      workflow: "lead-follow-up",
      triggerKey: "form-submission-41",
      input: { email: "jordan@example.com", zip: "80205" },
      startedAt: new Date("2026-12-07T15:00:00.000Z"),
    };
    const finishedAt = new Date("2026-12-07T15:00:42.000Z");

    beforeEach(async () => {
      repository = await createEmptyRepository();
    });

    async function startNewRun(overrides: Partial<NewRun> = {}): Promise<string> {
      const { run } = await repository.startRun({ ...newLead, ...overrides });
      return run.id;
    }

    describe("starting runs", () => {
      it("records a new run as running with its input", async () => {
        const started = await repository.startRun(newLead);

        expect(started.alreadyExisted).toBe(false);
        expect(started.run).toMatchObject({
          workflow: "lead-follow-up",
          triggerKey: "form-submission-41",
          input: { email: "jordan@example.com", zip: "80205" },
          status: "running",
          failedStep: null,
          failureReason: null,
          minutesSaved: 0,
          startedAt: newLead.startedAt,
          finishedAt: null,
        });
        await expect(repository.findRun(started.run.id)).resolves.toEqual(started.run);
      });

      it("keeps its own copy of the input", async () => {
        const input = { email: "jordan@example.com" };
        const { run } = await repository.startRun({ ...newLead, input });

        input.email = "changed@example.com";

        await expect(repository.findRun(run.id)).resolves.toMatchObject({
          input: { email: "jordan@example.com" },
        });
      });

      it("returns the existing run for a repeated trigger", async () => {
        const first = await repository.startRun(newLead);

        const second = await repository.startRun(newLead);

        expect(second).toEqual({ run: first.run, alreadyExisted: true });
      });

      it("treats the same trigger key in another workflow as a new run", async () => {
        const first = await repository.startRun(newLead);

        const other = await repository.startRun({ ...newLead, workflow: "review-triage" });

        expect(other.alreadyExisted).toBe(false);
        expect(other.run.id).not.toBe(first.run.id);
      });

      it.each([unknownRunId, "run-404", ""])(
        "finds nothing for an id it never issued: '%s'",
        async (runId) => {
          await expect(repository.findRun(runId)).resolves.toBeUndefined();
        },
      );
    });

    describe("steps", () => {
      it("returns a succeeded step with its output", async () => {
        const runId = await startNewRun();

        await repository.recordStepSucceeded({
          runId,
          name: "create-contact",
          idempotencyKey: `${runId}:create-contact`,
          output: { contactId: "c-101" },
          attempts: 2,
        });

        await expect(repository.findSucceededStep(runId, "create-contact")).resolves.toEqual({
          runId,
          name: "create-contact",
          idempotencyKey: `${runId}:create-contact`,
          status: "succeeded",
          output: { contactId: "c-101" },
          attempts: 2,
          lastError: null,
        });
      });

      it("does not return a failed step as succeeded", async () => {
        const runId = await startNewRun();

        await repository.recordStepFailed({
          runId,
          name: "create-deal",
          idempotencyKey: `${runId}:create-deal`,
          attempts: 1,
          error: "Property 'lead_source' does not exist",
        });

        await expect(repository.findSucceededStep(runId, "create-deal")).resolves.toBeUndefined();
      });

      it("lets a failed step succeed later", async () => {
        const runId = await startNewRun();
        const step = { runId, name: "create-deal", idempotencyKey: `${runId}:create-deal` };
        await repository.recordStepFailed({ ...step, attempts: 1, error: "bad field" });

        await repository.recordStepSucceeded({ ...step, output: { dealId: "d-7" }, attempts: 1 });

        await expect(repository.findSucceededStep(runId, "create-deal")).resolves.toMatchObject({
          status: "succeeded",
          output: { dealId: "d-7" },
          lastError: null,
        });
      });

      it("stores a step with no output as null", async () => {
        const runId = await startNewRun();

        await repository.recordStepSucceeded({
          runId,
          name: "notify-rep",
          idempotencyKey: `${runId}:notify-rep`,
          output: undefined,
          attempts: 1,
        });

        await expect(repository.findSucceededStep(runId, "notify-rep")).resolves.toMatchObject({
          output: null,
        });
      });

      it.each([unknownRunId, "run-404"])(
        "refuses steps for a run it does not hold: '%s'",
        async (runId) => {
          const step = { runId, name: "create-contact", idempotencyKey: `${runId}:create-contact` };

          await expect(
            repository.recordStepSucceeded({ ...step, output: null, attempts: 1 }),
          ).rejects.toThrow(RunNotFoundError);
          await expect(
            repository.recordStepFailed({ ...step, attempts: 1, error: "timeout" }),
          ).rejects.toThrow(RunNotFoundError);
        },
      );

      it("keeps steps of different runs apart", async () => {
        const firstRunId = await startNewRun();
        const secondRunId = await startNewRun({ triggerKey: "form-submission-42" });

        await repository.recordStepSucceeded({
          runId: firstRunId,
          name: "create-contact",
          idempotencyKey: `${firstRunId}:create-contact`,
          output: "first",
          attempts: 1,
        });

        await expect(
          repository.findSucceededStep(secondRunId, "create-contact"),
        ).resolves.toBeUndefined();
      });
    });

    describe("finishing runs", () => {
      it("marks a run succeeded with the minutes saved", async () => {
        const runId = await startNewRun();

        await repository.markSucceeded(runId, 12, finishedAt);

        await expect(repository.findRun(runId)).resolves.toMatchObject({
          status: "succeeded",
          minutesSaved: 12,
          finishedAt,
        });
      });

      it("moves a run to the dead-letter list and lists newest first", async () => {
        const olderRunId = await startNewRun();
        const newerRunId = await startNewRun({
          triggerKey: "form-submission-42",
          startedAt: new Date("2026-12-07T16:00:00.000Z"),
        });

        await repository.moveToDeadLetters(olderRunId, {
          failedStep: "create-deal",
          reason: "Property 'lead_source' does not exist",
          finishedAt,
        });
        await repository.moveToDeadLetters(newerRunId, {
          failedStep: null,
          reason: "invalid input",
          finishedAt,
        });

        const deadLetters = await repository.listDeadLetters();
        expect(deadLetters.map((run) => run.id)).toEqual([newerRunId, olderRunId]);
        expect(deadLetters[1]).toMatchObject({
          status: "dead_lettered",
          failedStep: "create-deal",
          failureReason: "Property 'lead_source' does not exist",
          finishedAt,
        });
      });

      it("reopens a dead-lettered run, clearing its failure", async () => {
        const runId = await startNewRun();
        await repository.moveToDeadLetters(runId, {
          failedStep: "create-deal",
          reason: "bad field",
          finishedAt,
        });

        const reopened = await repository.reopenDeadLetter(runId);

        const expected = {
          id: runId,
          status: "running",
          failedStep: null,
          failureReason: null,
          finishedAt: null,
        };
        expect(reopened).toMatchObject(expected);
        await expect(repository.findRun(runId)).resolves.toMatchObject(expected);
        await expect(repository.listDeadLetters()).resolves.toEqual([]);
      });

      it("reopens a run only once, and never one that is not dead-lettered", async () => {
        const deadRunId = await startNewRun();
        const runningRunId = await startNewRun({ triggerKey: "form-submission-42" });
        await repository.moveToDeadLetters(deadRunId, {
          failedStep: null,
          reason: "x",
          finishedAt,
        });

        const twice = await Promise.all([
          repository.reopenDeadLetter(deadRunId),
          repository.reopenDeadLetter(deadRunId),
        ]);

        expect(twice.filter((run) => run !== undefined)).toHaveLength(1);
        await expect(repository.reopenDeadLetter(runningRunId)).resolves.toBeUndefined();
      });

      it("moves only running runs to the dead-letter list, all at once", async () => {
        const firstRunning = await startNewRun();
        const secondRunning = await startNewRun({ triggerKey: "form-submission-42" });
        const finished = await startNewRun({ triggerKey: "form-submission-43" });
        await repository.markSucceeded(finished, 12, finishedAt);

        const moved = await repository.deadLetterRunningRuns("The service stopped", finishedAt);

        expect(moved.map((run) => run.id).sort()).toEqual([firstRunning, secondRunning].sort());
        expect(moved[0]).toMatchObject({
          status: "dead_lettered",
          failedStep: null,
          failureReason: "The service stopped",
          finishedAt,
        });
        await expect(repository.findRun(finished)).resolves.toMatchObject({ status: "succeeded" });
        await expect(repository.deadLetterRunningRuns("again", finishedAt)).resolves.toEqual([]);
      });

      it.each([unknownRunId, "run-404"])(
        "refuses to change a run it does not hold: '%s'",
        async (runId) => {
          await expect(repository.markSucceeded(runId, 12, finishedAt)).rejects.toThrow(
            RunNotFoundError,
          );
          await expect(
            repository.moveToDeadLetters(runId, { failedStep: null, reason: "x", finishedAt }),
          ).rejects.toThrow(RunNotFoundError);
          await expect(repository.reopenDeadLetter(runId)).rejects.toThrow(RunNotFoundError);
        },
      );
    });
  });
}
