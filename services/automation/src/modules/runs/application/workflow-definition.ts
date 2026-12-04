export interface StepRunner {
  // The run the steps belong to, for records keyed by run.
  readonly runId: string;
  // Runs one named step at most once per run. The action receives the step's
  // idempotency key to pass on to the vendor. When the run is resent, a step
  // that already succeeded is skipped and its stored output is returned.
  run<Output>(
    stepName: string,
    action: (idempotencyKey: string) => Promise<Output>,
  ): Promise<Output>;
}

export interface WorkflowDefinition<Input = unknown> {
  readonly name: string;
  readonly minutesSavedPerRun: number;
  parseInput(input: unknown): Input;
  execute(input: Input, steps: StepRunner): Promise<void>;
}
