export class UnknownWorkflowError extends Error {
  constructor(workflow: string) {
    super(`No workflow is registered as "${workflow}"`);
    this.name = "UnknownWorkflowError";
  }
}

export class InvalidWorkflowInputError extends Error {
  readonly problems: readonly string[];

  constructor(workflow: string, problems: readonly string[]) {
    super(`Input for "${workflow}" was rejected`);
    this.name = "InvalidWorkflowInputError";
    this.problems = problems;
  }
}

export class RunNotFoundError extends Error {
  constructor(runId: string) {
    super(`Run ${runId} does not exist`);
    this.name = "RunNotFoundError";
  }
}

export class RunNotResendableError extends Error {
  constructor(runId: string, status: string) {
    super(`Run ${runId} is ${status}; only dead-lettered runs can be resent`);
    this.name = "RunNotResendableError";
  }
}

export class StepFailedError extends Error {
  readonly stepName: string;

  constructor(stepName: string, reason: string, options?: ErrorOptions) {
    super(reason, options);
    this.name = "StepFailedError";
    this.stepName = stepName;
  }
}
