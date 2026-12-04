import { describe, expect, it } from "vitest";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { createScriptedModelProvider } from "./modules/models/testing/scripted-model-provider.ts";
import {
  signedWebhookRequest,
  testSigningSecret,
} from "./modules/webhooks/testing/signed-webhook-request.ts";

const enquiry = {
  name: "Achieng Otieno",
  email: null,
  phone: "0712 000 431",
  area: "South B",
  service: "storm_damage",
  propertyType: "residential",
  urgent: true,
};

function buildWithScriptedModel(answers: string[]) {
  const modelProvider = createScriptedModelProvider(answers);
  const service = buildAutomationService(
    loadConfiguration({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      RUN_STORE: "memory",
      WEBHOOK_SIGNING_SECRET: testSigningSecret,
      CONSOLE_API_TOKEN: "test-console-token-0123456789abcdef",
    }),
    { modelProvider },
  );
  return { service, modelProvider };
}

describe("lead follow-up in the assembled service", () => {
  it("accepts a signed lead and runs it through the model, the CRM and team chat", async () => {
    const { service, modelProvider } = buildWithScriptedModel([
      JSON.stringify(enquiry),
      JSON.stringify({ subject: null, body: "Hello Achieng, Collins will call you today." }),
    ]);

    const response = await service.inject(
      signedWebhookRequest({
        workflow: "lead-follow-up",
        eventId: "form-submission-7",
        body: JSON.stringify({ source: "website_form", message: "Storm damage in South B" }),
        signedAt: new Date(),
      }),
    );
    await service.close();

    expect(response.statusCode).toBe(202);
    expect(modelProvider.requests).toHaveLength(2);
    expect(modelProvider.requests[0]?.messages.at(-1)?.content).toBe("Storm damage in South B");
  });

  it("refuses a lead without a message before recording a run", async () => {
    const { service, modelProvider } = buildWithScriptedModel([]);

    const response = await service.inject(
      signedWebhookRequest({
        workflow: "lead-follow-up",
        eventId: "form-submission-8",
        body: JSON.stringify({ source: "website_form", name: "Achieng Otieno" }),
        signedAt: new Date(),
      }),
    );
    await service.close();

    expect(response.statusCode).toBe(422);
    expect(modelProvider.requests).toHaveLength(0);
  });
});
