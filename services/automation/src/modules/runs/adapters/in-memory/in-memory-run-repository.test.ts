import { describe, expect, it } from "vitest";
import { RunNotFoundError } from "../../application/run-errors.ts";
import { describeRunRepositoryContract } from "../../testing/run-repository-contract.ts";
import { createInMemoryRunRepository } from "./in-memory-run-repository.ts";

describeRunRepositoryContract("in-memory", async () => createInMemoryRunRepository());

describe("in-memory run repository", () => {
  it("rejects steps for a run it does not hold", async () => {
    const repository = createInMemoryRunRepository();

    await expect(
      repository.recordStepSucceeded({
        runId: "run-404",
        name: "create-contact",
        idempotencyKey: "run-404:create-contact",
        output: null,
        attempts: 1,
      }),
    ).rejects.toThrow(RunNotFoundError);
  });

  it("keeps its own copy of the input", async () => {
    const repository = createInMemoryRunRepository();
    const input = { email: "jordan@example.com" };

    const { run } = await repository.startRun({
      workflow: "lead-follow-up",
      triggerKey: "form-1",
      input,
      startedAt: new Date("2026-12-07T15:00:00.000Z"),
    });
    input.email = "changed@example.com";

    await expect(repository.findRun(run.id)).resolves.toMatchObject({
      input: { email: "jordan@example.com" },
    });
  });
});
