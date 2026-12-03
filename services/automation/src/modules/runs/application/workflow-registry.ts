import { UnknownWorkflowError } from "./run-errors.ts";
import type { WorkflowDefinition } from "./workflow-definition.ts";

export interface WorkflowRegistry {
  find(workflow: string): WorkflowDefinition;
}

export function createWorkflowRegistry(
  definitions: readonly WorkflowDefinition[],
): WorkflowRegistry {
  const definitionsByName = new Map<string, WorkflowDefinition>();
  for (const definition of definitions) {
    if (definitionsByName.has(definition.name)) {
      throw new Error(`Workflow "${definition.name}" is registered twice`);
    }
    definitionsByName.set(definition.name, definition);
  }

  return {
    find(workflow) {
      const definition = definitionsByName.get(workflow);
      if (definition === undefined) {
        throw new UnknownWorkflowError(workflow);
      }
      return definition;
    },
  };
}
