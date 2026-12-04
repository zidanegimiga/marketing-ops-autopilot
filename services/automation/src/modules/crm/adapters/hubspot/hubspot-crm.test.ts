import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import { created, createFakeHubspot, found, noResults } from "../../testing/fake-hubspot.ts";
import { createHubspotClient } from "./hubspot-client.ts";
import { createHubspotCrm } from "./hubspot-crm.ts";

const settings = { portalId: "1234567", pipeline: "default", dealStage: "appointmentscheduled" };

function crmWith(routes: Parameters<typeof createFakeHubspot>[0]) {
  const fake = createFakeHubspot(routes);
  const client = createHubspotClient(
    { accessToken: "test-hubspot-token", timeoutMilliseconds: 15_000 },
    fake.fetchFunction,
  );
  return { crm: createHubspotCrm(client, settings), calls: fake.calls };
}

const achieng = {
  name: "Achieng Atieno Otieno",
  email: "achieng@example.com",
  phone: "+254712000431",
  area: "South B",
};

const deal = {
  contactId: "501",
  title: "Storm damage, South B: Achieng Otieno",
  grade: "hot",
  score: 85,
  service: "storm_damage",
  assignedRep: "Collins Odhiambo",
  idempotencyKey: "run-1:create-deal",
} as const;

async function failureOf(promise: Promise<unknown>): Promise<StepFailure> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof StepFailure) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a StepFailure");
}

describe("HubSpot CRM", () => {
  describe("findOrCreateContact", () => {
    it("creates a lead contact when neither email nor phone is known", async () => {
      const { crm, calls } = crmWith({
        "POST /crm/v3/objects/contacts/search": [noResults, noResults],
        "POST /crm/v3/objects/contacts": created("501"),
      });

      const result = await crm.findOrCreateContact(achieng);

      expect(result).toEqual({ contactId: "501", created: true });
      expect(calls.map((call) => call.body)).toEqual([
        expect.objectContaining({
          filterGroups: [
            { filters: [{ propertyName: "email", operator: "EQ", value: "achieng@example.com" }] },
          ],
        }),
        expect.objectContaining({
          filterGroups: [
            { filters: [{ propertyName: "phone", operator: "EQ", value: "+254712000431" }] },
          ],
        }),
        {
          properties: {
            firstname: "Achieng",
            lastname: "Atieno Otieno",
            email: "achieng@example.com",
            phone: "+254712000431",
            city: "South B",
            lifecyclestage: "lead",
          },
        },
      ]);
      expect(calls[0]?.authorization).toBe("Bearer test-hubspot-token");
    });

    it("fills in only the missing details of a contact found by email", async () => {
      const { crm, calls } = crmWith({
        "POST /crm/v3/objects/contacts/search": found("777", {
          firstname: "Achieng",
          lastname: "Otieno",
          email: "achieng@example.com",
          phone: null,
          city: "Nairobi",
        }),
        "PATCH /crm/v3/objects/contacts/777": () => ({ status: 200, body: { id: "777" } }),
      });

      const result = await crm.findOrCreateContact(achieng);

      expect(result).toEqual({ contactId: "777", created: false });
      expect(calls.at(-1)).toMatchObject({
        method: "PATCH",
        body: { properties: { phone: "+254712000431" } },
      });
    });

    it("does not write to a contact that already has every detail", async () => {
      const { crm, calls } = crmWith({
        "POST /crm/v3/objects/contacts/search": found("777", {
          firstname: "A",
          lastname: "O",
          email: "achieng@example.com",
          phone: "+254700000000",
          city: "Karen",
        }),
      });

      await crm.findOrCreateContact(achieng);

      expect(calls.map((call) => call.method)).toEqual(["POST"]);
    });

    it("searches by phone when there is no email", async () => {
      const { crm, calls } = crmWith({
        "POST /crm/v3/objects/contacts/search": found("888"),
        "PATCH /crm/v3/objects/contacts/888": () => ({ status: 200, body: {} }),
      });

      const result = await crm.findOrCreateContact({ ...achieng, email: null });

      expect(result.contactId).toBe("888");
      expect(calls[0]?.body).toMatchObject({
        filterGroups: [{ filters: [{ propertyName: "phone" }] }],
      });
    });

    it("uses the existing id when HubSpot reports a duplicate the search had not seen yet", async () => {
      const { crm } = crmWith({
        "POST /crm/v3/objects/contacts/search": [noResults, noResults],
        "POST /crm/v3/objects/contacts": () => ({
          status: 409,
          body: { message: "Contact already exists. Existing ID: 9001" },
        }),
      });

      expect(await crm.findOrCreateContact(achieng)).toEqual({ contactId: "9001", created: false });
    });
  });

  describe("findCustomer", () => {
    it("finds the contact by email and reads their deals, newest first", async () => {
      const { crm, calls } = crmWith({
        "POST /crm/v3/objects/contacts/search": found("501", {
          firstname: "Achieng",
          lastname: "Otieno",
        }),
        "GET /crm/v4/objects/contacts/501/associations/deals?limit=100": () => ({
          status: 200,
          body: { results: [{ toObjectId: 901 }, { toObjectId: "902" }] },
        }),
        "POST /crm/v3/objects/deals/batch/read": () => ({
          status: 200,
          body: {
            results: [
              {
                id: "901",
                properties: {
                  dealname: "Reroof, South B",
                  dealstage: "closedwon",
                  amount: "480000",
                  createdate: "2026-08-02T09:00:00.000Z",
                  closedate: "2026-09-14T15:00:00.000Z",
                },
              },
              {
                id: "902",
                properties: {
                  dealname: "Leak inspection",
                  dealstage: "custom-stage-7",
                  amount: "",
                  createdate: "2026-11-20T09:00:00.000Z",
                  closedate: null,
                },
              },
            ],
          },
        }),
      });

      const history = await crm.findCustomer({ email: "achieng@example.com", phone: null });

      expect(history).toEqual({
        contactId: "501",
        name: "Achieng Otieno",
        url: "https://app.hubspot.com/contacts/1234567/record/0-1/501",
        deals: [
          {
            name: "Leak inspection",
            stage: "custom-stage-7",
            amount: null,
            createdOn: "2026-11-20",
            closedOn: null,
          },
          {
            name: "Reroof, South B",
            stage: "Closed won",
            amount: "480000",
            createdOn: "2026-08-02",
            closedOn: "2026-09-14",
          },
        ],
      });
      expect(calls.at(-1)?.body).toEqual({
        properties: ["dealname", "dealstage", "amount", "createdate", "closedate"],
        inputs: [{ id: "901" }, { id: "902" }],
      });
    });

    it("tries the phone when the email has no match, and skips reading deals when there are none", async () => {
      const { crm, calls } = crmWith({
        "POST /crm/v3/objects/contacts/search": [noResults, found("502")],
        "GET /crm/v4/objects/contacts/502/associations/deals?limit=100": () => ({
          status: 200,
          body: { results: [] },
        }),
      });

      const history = await crm.findCustomer({
        email: "achieng@example.com",
        phone: "+254712000431",
      });

      expect(history).toMatchObject({ contactId: "502", name: null, deals: [] });
      expect(calls.map(({ method }) => method)).toEqual(["POST", "POST", "GET"]);
    });

    it("finds no one without a match", async () => {
      const { crm, calls } = crmWith({ "POST /crm/v3/objects/contacts/search": noResults });

      expect(await crm.findCustomer({ email: null, phone: "+254712000431" })).toBeNull();
      expect(await crm.findCustomer({ email: null, phone: null })).toBeNull();
      expect(calls).toHaveLength(1);
    });
  });

  describe("createDeal", () => {
    it("creates the deal with its lead properties, linked to the contact", async () => {
      const { crm, calls } = crmWith({
        "POST /crm/v3/objects/deals/search": noResults,
        "POST /crm/v3/objects/deals": created("3001"),
      });

      const result = await crm.createDeal(deal);

      expect(result).toEqual({
        dealId: "3001",
        url: "https://app.hubspot.com/contacts/1234567/record/0-3/3001",
        created: true,
      });
      expect(calls[1]?.body).toEqual({
        properties: {
          dealname: "Storm damage, South B: Achieng Otieno",
          pipeline: "default",
          dealstage: "appointmentscheduled",
          autopilot_key: "run-1:create-deal",
          lead_grade: "hot",
          lead_score: "85",
          lead_service: "storm_damage",
          assigned_rep: "Collins Odhiambo",
        },
        associations: [
          {
            to: { id: "501" },
            types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 3 }],
          },
        ],
      });
    });

    it("returns the deal already created with the same key instead of a second one", async () => {
      const { crm, calls } = crmWith({
        "POST /crm/v3/objects/deals/search": found("3001", { autopilot_key: "run-1:create-deal" }),
      });

      const result = await crm.createDeal(deal);

      expect(result).toMatchObject({ dealId: "3001", created: false });
      expect(calls).toHaveLength(1);
    });

    it("leaves out the link when no portal id is set", async () => {
      const fake = createFakeHubspot({
        "POST /crm/v3/objects/deals/search": noResults,
        "POST /crm/v3/objects/deals": created("3001"),
      });
      const client = createHubspotClient(
        { accessToken: "test-hubspot-token", timeoutMilliseconds: 15_000 },
        fake.fetchFunction,
      );

      const result = await createHubspotCrm(client, { ...settings, portalId: null }).createDeal(
        deal,
      );

      expect(result.url).toBeNull();
    });

    it("fails permanently, naming the property, when a custom property was deleted", async () => {
      const { crm } = crmWith({
        "POST /crm/v3/objects/deals/search": noResults,
        "POST /crm/v3/objects/deals": () => ({
          status: 400,
          body: {
            status: "error",
            category: "VALIDATION_ERROR",
            message: `Property values were not valid: ${JSON.stringify([
              {
                isValid: false,
                message: 'Property "lead_grade" does not exist',
                error: "PROPERTY_DOESNT_EXIST",
                name: "lead_grade",
              },
            ])}`,
          },
        }),
      });

      const failure = await failureOf(crm.createDeal(deal));

      expect(failure).toMatchObject({
        kind: "permanent",
        message: 'HubSpot answered 400: Property "lead_grade" does not exist',
      });
    });
  });
});
