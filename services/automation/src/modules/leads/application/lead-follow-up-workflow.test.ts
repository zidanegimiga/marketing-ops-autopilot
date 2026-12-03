import { describe, expect, it } from "vitest";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import type { StepRunner } from "../../runs/application/workflow-definition.ts";
import { permanentFailure } from "../../runs/domain/step-failure.ts";
import { haldenSalesTeam } from "../adapters/static/halden-sales-team.ts";
import { haldenServiceAreas } from "../adapters/static/halden-service-areas.ts";
import { createEnrichLead, leadEnrichmentHandlers } from "../domain/enrich-lead.ts";
import { territoryRouting } from "../domain/lead-routing.ts";
import { weightedScoring } from "../domain/lead-scoring.ts";
import { createLeadFollowUpWorkflow, type LeadSubmission } from "./lead-follow-up-workflow.ts";
import { createReadEnquiry } from "./read-enquiry.ts";

// Runs each step straight away and keeps its output, like the run log does.
function createRecordingSteps() {
  const outputs = new Map<string, unknown>();
  const steps: StepRunner = {
    async run(name, action) {
      const output = await action(`run-1:${name}`);
      outputs.set(name, output);
      return output;
    },
  };
  return { steps, outputs };
}

function workflowAnswering(...answers: Array<string | Error>) {
  const provider = createScriptedModelProvider(answers);
  const workflow = createLeadFollowUpWorkflow({
    readEnquiry: createReadEnquiry(createGenerateStructured(provider)),
    enrichLead: createEnrichLead(leadEnrichmentHandlers(haldenServiceAreas)),
    scoring: weightedScoring,
    routing: territoryRouting,
    team: haldenSalesTeam,
  });
  return { workflow, provider };
}

const stormEnquiry = {
  name: "Achieng Otieno",
  email: null,
  phone: "0712 000 431",
  area: "South B",
  service: "storm_damage",
  propertyType: "residential",
  urgent: true,
};

const submission: LeadSubmission = {
  source: "website_form",
  message:
    "Last night's storm lifted iron sheets on our house in South B and water is coming in. Achieng, 0712 000 431.",
};

describe("lead follow-up workflow", () => {
  it("reads, enriches, scores and routes a lead, recording each step", async () => {
    const { workflow } = workflowAnswering(JSON.stringify(stormEnquiry));
    const { steps, outputs } = createRecordingSteps();

    await workflow.execute(workflow.parseInput(submission), steps);

    expect([...outputs.keys()]).toEqual(["read-enquiry", "enrich", "score", "route"]);
    expect(outputs.get("read-enquiry")).toMatchObject({ model: "scripted-model", attempts: 1 });
    expect(outputs.get("enrich")).toMatchObject({
      status: "accepted",
      lead: {
        phone: "+254712000431",
        area: { status: "in-area", name: "South B", zone: "south" },
      },
    });
    expect(outputs.get("score")).toMatchObject({ grade: "hot", points: 85 });
    expect(outputs.get("route")).toMatchObject({
      repName: "Collins Odhiambo",
      reason: "south territory",
    });
  });

  it("prefers the fields typed into the form over what the model read", async () => {
    const { workflow } = workflowAnswering(JSON.stringify(stormEnquiry));
    const { steps, outputs } = createRecordingSteps();

    await workflow.execute(
      workflow.parseInput({ ...submission, phone: "+254 722 000 156", area: "Lavington" }),
      steps,
    );

    expect(outputs.get("enrich")).toMatchObject({
      lead: { phone: "+254722000156", area: { name: "Lavington", zone: "west" } },
    });
    expect(outputs.get("route")).toMatchObject({ repName: "Njeri Wambugu" });
  });

  it("stops after enrichment when the lead is rejected", async () => {
    const { workflow } = workflowAnswering(
      JSON.stringify({ ...stormEnquiry, phone: null, email: null }),
    );
    const { steps, outputs } = createRecordingSteps();

    await workflow.execute(
      workflow.parseInput({ ...submission, message: "Need a roof quote" }),
      steps,
    );

    expect([...outputs.keys()]).toEqual(["read-enquiry", "enrich"]);
    expect(outputs.get("enrich")).toMatchObject({
      status: "rejected",
      reason: "no_contact_details",
    });
  });

  it("lets a model failure fail the step so the run log can retry or dead-letter it", async () => {
    const { workflow } = workflowAnswering(permanentFailure("model did not answer"));
    const { steps, outputs } = createRecordingSteps();

    await expect(workflow.execute(workflow.parseInput(submission), steps)).rejects.toThrow(
      "model did not answer",
    );
    expect(outputs.size).toBe(0);
  });

  it.each([
    ["no message", { source: "website_form" }],
    ["an empty message", { source: "website_form", message: "   " }],
    ["an unknown source", { source: "billboard", message: "Roof quote please" }],
  ])("refuses input with %s", (_case, input) => {
    const { workflow } = workflowAnswering();

    expect(() => workflow.parseInput(input)).toThrow();
  });
});
