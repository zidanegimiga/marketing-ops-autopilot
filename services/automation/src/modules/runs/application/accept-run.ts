import { ZodError } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import type { RunStatus } from "../domain/run.ts";
import { InvalidWorkflowInputError } from "./run-errors.ts";
import type { RunRepository } from "./run-repository.ts";
import type { RunScheduler } from "./run-scheduler.ts";
import type { WorkflowDefinition } from "./workflow-definition.ts";
import type { WorkflowRegistry } from "./workflow-registry.ts";

export interface AcceptRunRequest {
  readonly workflow: string;
  readonly triggerKey: string;
  readonly input: unknown;
}

export interface AcceptRunOutcome {
  readonly runId: string;
  readonly status: RunStatus;
  // True when the same event was received before; the earlier run is reported
  // and nothing is scheduled again.
  readonly duplicate: boolean;
}

export interface AcceptRunDependencies {
  readonly repository: RunRepository;
  readonly workflows: WorkflowRegistry;
  readonly scheduler: RunScheduler;
  readonly clock: Clock;
}

export type AcceptRun = (request: AcceptRunRequest) => Promise<AcceptRunOutcome>;

// Checks and records a run, then hands it to the scheduler. The caller gets
// the run id straight away instead of waiting for every step.
export function createAcceptRun({
  repository,
  workflows,
  scheduler,
  clock,
}: AcceptRunDependencies): AcceptRun {
  return async function acceptRun(request) {
    const definition = workflows.find(request.workflow);
    assertValidInput(definition, request.input);

    const { run, alreadyExisted } = await repository.startRun({
      workflow: request.workflow,
      triggerKey: request.triggerKey,
      input: request.input,
      startedAt: clock.now(),
    });
    if (alreadyExisted) {
      return { runId: run.id, status: run.status, duplicate: true };
    }

    scheduler.schedule(run, definition);
    return { runId: run.id, status: run.status, duplicate: false };
  };
}

function assertValidInput(definition: WorkflowDefinition, input: unknown): void {
  try {
    definition.parseInput(input);
  } catch (error) {
    throw new InvalidWorkflowInputError(definition.name, describeInputProblems(error));
  }
}

// Field paths and rule messages only; the rejected values stay out of
// responses and logs because they may hold personal data.
function describeInputProblems(error: unknown): string[] {
  if (error instanceof ZodError) {
    return error.issues.map((issue) => `${issue.path.join(".") || "(body)"}: ${issue.message}`);
  }
  return [error instanceof Error ? error.message : "input was rejected"];
}
