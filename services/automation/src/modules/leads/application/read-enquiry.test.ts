import { describe, expect, it } from "vitest";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import { createReadEnquiry } from "./read-enquiry.ts";

const message =
  "Hello, Achieng Otieno here. Last night's storm lifted iron sheets on our house in Kilimani and water is coming into the bedroom. Please call 0712 000 431.";

const answer = {
  name: "Achieng Otieno",
  email: null,
  phone: "0712 000 431",
  area: "Kilimani",
  service: "storm_damage",
  propertyType: "residential",
  urgent: true,
};

describe("readEnquiry", () => {
  it("returns the fields the model read from the message", async () => {
    const provider = createScriptedModelProvider([JSON.stringify(answer)]);

    const result = await createReadEnquiry(createGenerateStructured(provider))(message);

    expect(result).toEqual({ value: answer, attempts: 1, model: "scripted-model" });
  });

  it("sends the message as the prompt with the business described in the instructions", async () => {
    const provider = createScriptedModelProvider([JSON.stringify(answer)]);

    await createReadEnquiry(createGenerateStructured(provider))(message);

    const [system, user] = provider.requests[0]?.messages ?? [];
    expect(system?.content).toContain("Halden Roofing & Exteriors");
    expect(system?.content).toContain("Nairobi, Kenya");
    expect(user).toEqual({ role: "user", content: message });
  });

  it("asks again when the property type is missing", async () => {
    const { propertyType: _, ...withoutPropertyType } = answer;
    const provider = createScriptedModelProvider([
      JSON.stringify(withoutPropertyType),
      JSON.stringify(answer),
    ]);

    const result = await createReadEnquiry(createGenerateStructured(provider))(message);

    expect(result.attempts).toBe(2);
    expect(provider.requests[1]?.messages.at(-1)?.content).toContain("- propertyType: ");
  });

  it("asks again when the service is not one of the known types", async () => {
    const provider = createScriptedModelProvider([
      JSON.stringify({ ...answer, service: "leak" }),
      JSON.stringify(answer),
    ]);

    const result = await createReadEnquiry(createGenerateStructured(provider))(message);

    expect(result.attempts).toBe(2);
    expect(provider.requests[1]?.messages.at(-1)?.content).toContain("- service: ");
  });
});
