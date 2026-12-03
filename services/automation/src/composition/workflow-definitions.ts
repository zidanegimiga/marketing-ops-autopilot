import type { WorkflowDefinition } from "../modules/runs/application/workflow-definition.ts";

// The workflows the service runs. Each workflow module adds its definition
// here, built from the adapters it needs.
export function createWorkflowDefinitions(): WorkflowDefinition[] {
  return [];
}
