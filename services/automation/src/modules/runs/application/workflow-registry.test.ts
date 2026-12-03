import { describe, expect, it } from "vitest";
import { createCountingCrm, createSampleWorkflow } from "../testing/sample-workflow.ts";
import { UnknownWorkflowError } from "./run-errors.ts";
import { createWorkflowRegistry } from "./workflow-registry.ts";

describe("workflow registry", () => {
  const sampleWorkflow = createSampleWorkflow(createCountingCrm());

  it("finds a workflow by name", () => {
    const registry = createWorkflowRegistry([sampleWorkflow]);

    expect(registry.find("sample-lead").name).toBe("sample-lead");
  });

  it("throws for a name that is not registered", () => {
    const registry = createWorkflowRegistry([sampleWorkflow]);

    expect(() => registry.find("weekly-report")).toThrow(UnknownWorkflowError);
  });

  it("refuses two workflows with the same name", () => {
    expect(() => createWorkflowRegistry([sampleWorkflow, sampleWorkflow])).toThrow(
      'Workflow "sample-lead" is registered twice',
    );
  });
});
