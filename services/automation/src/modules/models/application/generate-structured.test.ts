import { describe, expect, it } from "vitest";
import { z } from "zod";
import { StepFailure, transientFailure } from "../../runs/domain/step-failure.ts";
import { createScriptedModelProvider } from "../testing/scripted-model-provider.ts";
import { createGenerateStructured } from "./generate-structured.ts";

const contactSchema = z.object({
  name: z.string(),
  postalCode: z.string().regex(/^\d{5}$/),
});

const request = {
  system: "Extract the contact.",
  prompt: "Hi, Wanjiru here, 00800.",
  schema: contactSchema,
};

describe("generateStructured", () => {
  it("returns the parsed value when the first answer fits", async () => {
    const provider = createScriptedModelProvider(['{"name":"Wanjiru","postalCode":"00800"}']);

    const result = await createGenerateStructured(provider)(request);

    expect(result).toEqual({
      value: { name: "Wanjiru", postalCode: "00800" },
      attempts: 1,
      model: "scripted-model",
    });
  });

  it("sends the system prompt, the user prompt, a JSON schema and temperature 0", async () => {
    const provider = createScriptedModelProvider(['{"name":"Wanjiru","postalCode":"00800"}']);

    await createGenerateStructured(provider)(request);

    expect(provider.requests).toEqual([
      {
        messages: [
          { role: "system", content: "Extract the contact." },
          { role: "user", content: "Hi, Wanjiru here, 00800." },
        ],
        responseSchema: expect.objectContaining({
          type: "object",
          properties: expect.objectContaining({ name: { type: "string" } }),
          required: ["name", "postalCode"],
        }),
        temperature: 0,
      },
    ]);
  });

  it("accepts JSON wrapped in a code fence", async () => {
    const provider = createScriptedModelProvider([
      '```json\n{"name":"Wanjiru","postalCode":"00800"}\n```',
    ]);

    const result = await createGenerateStructured(provider)(request);

    expect(result.value).toEqual({ name: "Wanjiru", postalCode: "00800" });
  });

  it("asks once more with the problems when the answer does not fit", async () => {
    const provider = createScriptedModelProvider([
      '{"name":"Wanjiru","postalCode":"008"}',
      '{"name":"Wanjiru","postalCode":"00800"}',
    ]);

    const result = await createGenerateStructured(provider)(request);

    expect(result).toMatchObject({ value: { name: "Wanjiru", postalCode: "00800" }, attempts: 2 });
    const repair = provider.requests[1]?.messages ?? [];
    expect(repair.slice(2)).toEqual([
      { role: "assistant", content: '{"name":"Wanjiru","postalCode":"008"}' },
      { role: "user", content: expect.stringContaining("- postalCode: ") },
    ]);
  });

  it("explains when the answer is not JSON at all", async () => {
    const provider = createScriptedModelProvider([
      "Sure! The contact is Wanjiru.",
      '{"name":"Wanjiru","postalCode":"00800"}',
    ]);

    await createGenerateStructured(provider)(request);

    expect(provider.requests[1]?.messages.at(-1)?.content).toContain(
      "the answer is not valid JSON",
    );
  });

  it("fails the step permanently after a second miss", async () => {
    const provider = createScriptedModelProvider(["not json", '{"name":"Wanjiru"}']);

    const result = createGenerateStructured(provider)(request);

    await expect(result).rejects.toBeInstanceOf(StepFailure);
    await expect(result).rejects.toMatchObject({
      kind: "permanent",
      message: expect.stringContaining("scripted-model did not return valid JSON after 2 attempts"),
    });
  });

  it("passes provider failures through unchanged, so transient ones are retried", async () => {
    const outage = transientFailure("Ollama is not reachable");
    const provider = createScriptedModelProvider([outage]);

    await expect(createGenerateStructured(provider)(request)).rejects.toBe(outage);
  });
});
