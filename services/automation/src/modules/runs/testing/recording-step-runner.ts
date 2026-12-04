import type { StepRunner } from "../application/workflow-definition.ts";

// Runs each step straight away and keeps its output as JSON, like the run log
// does, without retries. Steps named in `completed` are skipped with the given
// output, as on a resent run.
export function createRecordingStepRunner(
  runId = "run-1",
  completed: Readonly<Record<string, unknown>> = {},
) {
  const outputs = new Map<string, unknown>(Object.entries(completed));
  const ran: string[] = [];
  const steps: StepRunner = {
    runId,
    async run(name, action) {
      if (outputs.has(name)) {
        return outputs.get(name) as never;
      }
      const output = await action(`${runId}:${name}`);
      ran.push(name);
      const stored = output === undefined ? undefined : JSON.parse(JSON.stringify(output));
      outputs.set(name, stored);
      return stored;
    },
  };
  return { steps, outputs, ran };
}
