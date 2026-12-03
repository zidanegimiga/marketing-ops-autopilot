import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryRunRepository } from "../adapters/in-memory/in-memory-run-repository.ts";
import { permanentFailure, transientFailure } from "../domain/step-failure.ts";
import { createRecordingWait, testRetryPolicy } from "../testing/run-test-doubles.ts";
import { StepFailedError } from "./run-errors.ts";
import type { RunRepository } from "./run-repository.ts";
import { createStepRunner } from "./step-runner.ts";

describe("step runner", () => {
  let repository: RunRepository;
  let recordingWait: ReturnType<typeof createRecordingWait>;
  let runId: string;

  beforeEach(async () => {
    repository = createInMemoryRunRepository({ createRunId: () => "run-1" });
    recordingWait = createRecordingWait();
    const started = await repository.startRun({
      workflow: "lead-follow-up",
      triggerKey: "form-1",
      input: {},
      startedAt: new Date("2026-12-07T15:00:00.000Z"),
    });
    runId = started.run.id;
  });

  function stepRunner() {
    return createStepRunner(runId, {
      repository,
      retryPolicy: testRetryPolicy,
      wait: recordingWait.wait,
      randomFraction: () => 1,
    });
  }

  function failingThenSucceeding(failures: unknown[], output: unknown) {
    const receivedKeys: string[] = [];
    const action = async (idempotencyKey: string) => {
      receivedKeys.push(idempotencyKey);
      const failure = failures.shift();
      if (failure !== undefined) {
        throw failure;
      }
      return output;
    };
    return { action, receivedKeys };
  }

  it("runs the action with the step's idempotency key and stores the output", async () => {
    const { action, receivedKeys } = failingThenSucceeding([], { contactId: "c-101" });

    await expect(stepRunner().run("create-contact", action)).resolves.toEqual({
      contactId: "c-101",
    });

    expect(receivedKeys).toEqual(["run-1:create-contact"]);
    await expect(repository.findSucceededStep(runId, "create-contact")).resolves.toMatchObject({
      output: { contactId: "c-101" },
      attempts: 1,
    });
  });

  it("skips a step that already succeeded and returns its stored output", async () => {
    await stepRunner().run("create-contact", async () => ({ contactId: "c-101" }));
    const { action, receivedKeys } = failingThenSucceeding([], { contactId: "c-999" });

    const output = await stepRunner().run("create-contact", action);

    expect(output).toEqual({ contactId: "c-101" });
    expect(receivedKeys).toEqual([]);
  });

  it("retries transient failures with backoff and the same key", async () => {
    const { action, receivedKeys } = failingThenSucceeding(
      [transientFailure("429 Too Many Requests"), transientFailure("timeout")],
      "sent",
    );

    await expect(stepRunner().run("post-to-slack", action)).resolves.toBe("sent");

    expect(receivedKeys).toEqual([
      "run-1:post-to-slack",
      "run-1:post-to-slack",
      "run-1:post-to-slack",
    ]);
    expect(recordingWait.delays).toEqual([100, 200]);
    await expect(repository.findSucceededStep(runId, "post-to-slack")).resolves.toMatchObject({
      attempts: 3,
    });
  });

  it("stops at once on a permanent failure", async () => {
    const { action, receivedKeys } = failingThenSucceeding(
      [permanentFailure("Property 'lead_source' does not exist")],
      "unused",
    );

    const result = stepRunner().run("create-contact", action);

    await expect(result).rejects.toThrow(StepFailedError);
    await expect(result).rejects.toMatchObject({
      stepName: "create-contact",
      message: "Property 'lead_source' does not exist",
    });
    expect(receivedKeys).toHaveLength(1);
    expect(recordingWait.delays).toEqual([]);
  });

  it("gives up after the last attempt of a transient failure", async () => {
    const { action, receivedKeys } = failingThenSucceeding(
      [transientFailure("503"), transientFailure("503"), transientFailure("503")],
      "unused",
    );

    await expect(stepRunner().run("post-to-slack", action)).rejects.toThrow("503");

    expect(receivedKeys).toHaveLength(3);
    expect(recordingWait.delays).toEqual([100, 200]);
    await expect(repository.findSucceededStep(runId, "post-to-slack")).resolves.toBeUndefined();
  });
});
