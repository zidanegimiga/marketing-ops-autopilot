import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createInMemoryCrm } from "../../crm/adapters/memory/in-memory-crm.ts";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import { createInMemoryLeadReplyRepository } from "../../replies/adapters/in-memory/in-memory-lead-reply-repository.ts";
import { createReplyTracking } from "../../replies/application/track-replies.ts";
import { permanentFailure } from "../../runs/domain/step-failure.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { haldenSalesTeam } from "../adapters/static/halden-sales-team.ts";
import { haldenServiceAreas } from "../adapters/static/halden-service-areas.ts";
import { createEnrichLead, leadEnrichmentHandlers } from "../domain/enrich-lead.ts";
import { territoryRouting } from "../domain/lead-routing.ts";
import { weightedScoring } from "../domain/lead-scoring.ts";
import { createDraftReply } from "./draft-reply.ts";
import { createLeadFollowUpWorkflow, type LeadSubmission } from "./lead-follow-up-workflow.ts";
import { createReadEnquiry } from "./read-enquiry.ts";

const draftAnswer = JSON.stringify({
  subject: null,
  body: "Hello Achieng, Collins will call you today.",
});

function workflowAnswering(...answers: Array<string | Error>) {
  const provider = createScriptedModelProvider(answers);
  const generateStructured = createGenerateStructured(provider);
  const crm = createInMemoryCrm();
  const { chat, posts } = createRecordingTeamChat();
  const replyRepository = createInMemoryLeadReplyRepository();
  const workflow = createLeadFollowUpWorkflow({
    readEnquiry: createReadEnquiry(generateStructured),
    enrichLead: createEnrichLead(leadEnrichmentHandlers(haldenServiceAreas)),
    scoring: weightedScoring,
    routing: territoryRouting,
    team: haldenSalesTeam,
    draftReply: createDraftReply(generateStructured),
    crm,
    teamChat: chat,
    replies: createReplyTracking({
      repository: replyRepository,
      clock: createFixedClock(new Date("2026-12-07T08:00:00.000Z")),
      escalationMinutes: 120,
    }),
  });
  return { workflow, provider, crm, posts, replyRepository };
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
  it("runs every step in order, recording each one", async () => {
    const { workflow } = workflowAnswering(JSON.stringify(stormEnquiry), draftAnswer);
    const { steps, outputs } = createRecordingStepRunner();

    await workflow.execute(workflow.parseInput(submission), steps);

    expect([...outputs.keys()]).toEqual([
      "read-enquiry",
      "enrich",
      "score",
      "route",
      "draft-reply",
      "record-reply",
      "create-contact",
      "create-deal",
      "notify-rep",
      "remember-alert",
    ]);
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

  it("records the lead in the CRM with the step's key and tells the rep in the leads channel", async () => {
    const { workflow, crm, posts } = workflowAnswering(JSON.stringify(stormEnquiry), draftAnswer);
    const { steps } = createRecordingStepRunner();

    await workflow.execute(workflow.parseInput(submission), steps);

    expect([...crm.contacts.values()]).toEqual([
      { name: "Achieng Otieno", email: null, phone: "+254712000431", area: "South B" },
    ]);
    expect([...crm.deals.values()]).toEqual([
      {
        contactId: "contact-1",
        title: "Storm damage, South B: Achieng Otieno",
        grade: "hot",
        score: 85,
        service: "storm_damage",
        assignedRep: "Collins Odhiambo",
        idempotencyKey: "run-1:create-deal",
      },
    ]);
    expect(posts).toEqual([
      {
        destination: "leads",
        message: expect.objectContaining({
          headline: "Hot lead: storm damage in South B",
          sections: expect.arrayContaining([
            {
              title: "Drafted text message",
              text: "Hello Achieng, Collins will call you today.\n\nCollins Odhiambo, Halden Roofing",
              quoted: true,
            },
          ]),
        }),
      },
    ]);
  });

  it("saves the reply under the run id, offers its buttons and remembers the alert", async () => {
    const { workflow, posts, replyRepository } = workflowAnswering(
      JSON.stringify(stormEnquiry),
      draftAnswer,
    );
    const { steps } = createRecordingStepRunner("run-5");

    await workflow.execute(workflow.parseInput(submission), steps);

    const alert = posts[0]?.message;
    expect(alert?.actions).toEqual([
      {
        kind: "link",
        label: "Open in WhatsApp",
        url: expect.stringMatching(/^https:\/\/wa\.me\/254712000431\?text=Hello%20Achieng/),
      },
      { kind: "button", actionId: "mark-reply-sent", label: "Mark as sent", value: "run-5" },
    ]);
    expect(await replyRepository.find("run-5")).toMatchObject({
      repId: "collins-odhiambo",
      repName: "Collins Odhiambo",
      channel: "text_message",
      recipient: { name: "Achieng Otieno", email: null, phone: "+254712000431" },
      status: "awaiting",
      escalationDueAt: new Date("2026-12-07T10:00:00.000Z"),
      alert: { channel: "leads", messageId: "message-1", content: alert },
    });
  });

  it("prefers the fields typed into the form over what the model read", async () => {
    const { workflow } = workflowAnswering(JSON.stringify(stormEnquiry), draftAnswer);
    const { steps, outputs } = createRecordingStepRunner();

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
    const { workflow, crm, posts } = workflowAnswering(
      JSON.stringify({ ...stormEnquiry, phone: null, email: null }),
    );
    const { steps, outputs } = createRecordingStepRunner();

    await workflow.execute(
      workflow.parseInput({ ...submission, message: "Need a roof quote" }),
      steps,
    );

    expect([...outputs.keys()]).toEqual(["read-enquiry", "enrich"]);
    expect(outputs.get("enrich")).toMatchObject({
      status: "rejected",
      reason: "no_contact_details",
    });
    expect(crm.contacts.size).toBe(0);
    expect(posts).toEqual([]);
  });

  it("lets a model failure fail the step so the run log can retry or dead-letter it", async () => {
    const { workflow } = workflowAnswering(permanentFailure("model did not answer"));
    const { steps, outputs } = createRecordingStepRunner();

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
