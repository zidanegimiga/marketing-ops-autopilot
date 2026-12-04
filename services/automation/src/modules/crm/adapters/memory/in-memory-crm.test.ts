import { describe, expect, it } from "vitest";
import { createInMemoryCrm } from "./in-memory-crm.ts";

const achieng = { name: "Achieng Otieno", email: null, phone: "+254712000431", area: "South B" };

const deal = {
  contactId: "contact-1",
  title: "Storm damage, South B: Achieng Otieno",
  grade: "hot",
  score: 85,
  service: "storm_damage",
  assignedRep: "Collins Odhiambo",
  idempotencyKey: "run-1:create-deal",
} as const;

describe("in-memory CRM", () => {
  it("finds a customer by email or phone with their deals, newest first", async () => {
    const crm = createInMemoryCrm();
    await crm.findOrCreateContact(achieng);
    await crm.createDeal(deal);
    await crm.createDeal({ ...deal, title: "Gutters, South B", idempotencyKey: "run-2" });

    const history = await crm.findCustomer({ email: null, phone: "+254712000431" });

    expect(history).toEqual({
      contactId: "contact-1",
      name: "Achieng Otieno",
      url: null,
      deals: [
        { name: "Gutters, South B", stage: "Open", amount: null, createdOn: null, closedOn: null },
        { name: deal.title, stage: "Open", amount: null, createdOn: null, closedOn: null },
      ],
    });
    expect(await crm.findCustomer({ email: "someone@example.com", phone: null })).toBeNull();
  });

  it("creates a contact, then finds it again by phone and fills in what was missing", async () => {
    const crm = createInMemoryCrm();

    const first = await crm.findOrCreateContact(achieng);
    const second = await crm.findOrCreateContact({ ...achieng, email: "achieng@example.com" });

    expect(first).toEqual({ contactId: "contact-1", created: true });
    expect(second).toEqual({ contactId: "contact-1", created: false });
    expect(crm.contacts.get("contact-1")?.email).toBe("achieng@example.com");
  });

  it("creates one deal per idempotency key", async () => {
    const crm = createInMemoryCrm();

    const first = await crm.createDeal(deal);
    const repeat = await crm.createDeal(deal);

    expect(first).toEqual({ dealId: "deal-1", url: null, created: true });
    expect(repeat).toEqual({ dealId: "deal-1", url: null, created: false });
    expect(crm.deals.size).toBe(1);
  });
});
