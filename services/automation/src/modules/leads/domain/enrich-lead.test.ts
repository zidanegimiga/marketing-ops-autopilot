import { describe, expect, it } from "vitest";
import { buildLead } from "../testing/build-lead.ts";
import { createEnrichLead, type EnrichmentHandler, leadEnrichmentHandlers } from "./enrich-lead.ts";
import type { ServiceAreaDirectory } from "./service-area.ts";

const directory: ServiceAreaDirectory = {
  areas: [{ name: "Kilimani", zone: "west" }],
  outside: ["Thika"],
};

const enrichLead = createEnrichLead(leadEnrichmentHandlers(directory));

describe("createEnrichLead", () => {
  it("runs the handlers in order and accepts a lead that reaches the end", () => {
    const order: string[] = [];
    const record =
      (name: string): EnrichmentHandler =>
      (lead, next) => {
        order.push(name);
        return next(lead);
      };

    const outcome = createEnrichLead([record("first"), record("second")])(buildLead());

    expect(order).toEqual(["first", "second"]);
    expect(outcome.status).toBe("accepted");
  });

  it("stops at a handler that does not call next", () => {
    const stop: EnrichmentHandler = (lead) => ({
      status: "rejected",
      reason: "test_submission",
      lead,
    });
    const never: EnrichmentHandler = () => {
      throw new Error("should not run");
    };

    expect(createEnrichLead([stop, never])(buildLead()).status).toBe("rejected");
  });
});

describe("lead enrichment", () => {
  it("normalises contact details and resolves the area", () => {
    const outcome = enrichLead(
      buildLead({
        phone: "0721 000 318",
        email: " Brian.Mwangi@Example.com",
        areaText: "Kilimani",
      }),
    );

    expect(outcome).toEqual({
      status: "accepted",
      lead: expect.objectContaining({
        phone: "+254721000318",
        email: "brian.mwangi@example.com",
        area: { status: "in-area", name: "Kilimani", zone: "west", matchedBy: "name" },
        flags: [],
      }),
    });
  });

  it.each(["test", "Testing the form", "this is a test, ignore"])(
    "rejects the test submission %j",
    (message) => {
      expect(enrichLead(buildLead({ message }))).toMatchObject({
        status: "rejected",
        reason: "test_submission",
      });
    },
  );

  it("does not mistake a message that mentions testing for a test", () => {
    expect(enrichLead(buildLead({ message: "Can you test our roof for leaks?" })).status).toBe(
      "accepted",
    );
  });

  it("drops and flags contact details it cannot read", () => {
    const outcome = enrichLead(buildLead({ phone: "020 000 4310", email: "brian@" }));

    expect(outcome).toMatchObject({
      status: "rejected",
      reason: "no_contact_details",
      lead: { phone: null, email: null, flags: ["phone_unreadable", "email_unreadable"] },
    });
  });

  it("keeps a lead that can be reached one way", () => {
    expect(enrichLead(buildLead({ email: null })).status).toBe("accepted");
  });

  it.each([
    [null, "no_area_given"],
    ["near the big mall", "area_unknown"],
    ["Thika", "outside_service_area"],
  ] as const)("flags the area %j as %s and still accepts the lead", (areaText, flag) => {
    const outcome = enrichLead(buildLead({ areaText }));

    expect(outcome.status).toBe("accepted");
    expect(outcome.lead.flags).toEqual([flag]);
  });
});
