import { describe, expect, it } from "vitest";
import { createFakeHubspot } from "../../testing/fake-hubspot.ts";
import { createHubspotClient } from "./hubspot-client.ts";
import { ensureHubspotDealProperties, hubspotDealProperties } from "./hubspot-deal-properties.ts";

describe("ensureHubspotDealProperties", () => {
  it("creates missing properties and accepts the ones that already exist", async () => {
    const fake = createFakeHubspot({
      "POST /crm/v3/properties/deals": hubspotDealProperties.map((_, index) => () => ({
        status: index === 1 ? 409 : 201,
        body: {},
      })),
    });
    const client = createHubspotClient(
      { accessToken: "test-hubspot-token", timeoutMilliseconds: 15_000 },
      fake.fetchFunction,
    );

    const results = await ensureHubspotDealProperties(client);

    expect(results).toEqual([
      { name: "autopilot_key", status: "created" },
      { name: "lead_grade", status: "already exists" },
      { name: "lead_score", status: "created" },
      { name: "lead_service", status: "created" },
      { name: "assigned_rep", status: "created" },
    ]);
    expect(fake.calls[1]?.body).toMatchObject({
      name: "lead_grade",
      groupName: "dealinformation",
      type: "enumeration",
    });
  });
});
