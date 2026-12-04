import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { formSignatureHeaderName, prepareWebsiteFormRequest } from "./website-form-request.ts";

const secret = "test-form-secret-0123456789abcdef";

describe("prepareWebsiteFormRequest", () => {
  const prepared = prepareWebsiteFormRequest({
    url: "http://127.0.0.1:5678/webhook/lead-form",
    fields: { name: "Achieng Otieno", message: "Storm damage in South B" },
    submissionId: "sub-41",
    secret,
    now: new Date("2026-12-07T15:00:00.000Z"),
  });

  it("puts the submission id first, then the form's fields", () => {
    expect(JSON.parse(prepared.body)).toEqual({
      submissionId: "sub-41",
      name: "Achieng Otieno",
      message: "Storm damage in South B",
    });
  });

  it("signs the timestamp and the exact body", () => {
    const expected = createHmac("sha256", secret)
      .update(`1796655600.${prepared.body}`)
      .digest("hex");

    expect(prepared.headers[formSignatureHeaderName]).toBe(`t=1796655600,v1=${expected}`);
    expect(prepared.url).toBe("http://127.0.0.1:5678/webhook/lead-form");
  });
});
