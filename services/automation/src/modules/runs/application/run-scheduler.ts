import type { Run } from "../domain/run.ts";
import type { WorkflowDefinition } from "./workflow-definition.ts";

// Executes an accepted run without making the caller wait for it.
export interface RunScheduler {
  schedule(run: Run, definition: WorkflowDefinition): void;
}
