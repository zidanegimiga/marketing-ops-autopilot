import type { Run } from "../domain/run.ts";

// Tells a person that a run needs attention. Slack in the real service.
export interface FailureAlert {
  runDeadLettered(run: Run): Promise<void>;
}
