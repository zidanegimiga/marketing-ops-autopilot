import type { ContactDetails, Crm, DealDetails } from "../../application/crm.ts";

export interface InMemoryCrm extends Crm {
  readonly contacts: ReadonlyMap<string, ContactDetails>;
  readonly deals: ReadonlyMap<string, DealDetails>;
}

// Keeps contacts and deals for as long as the process runs. The default when
// no CRM account is set up, and the stand-in for tests.
export function createInMemoryCrm(): InMemoryCrm {
  const contacts = new Map<string, ContactDetails>();
  const deals = new Map<string, DealDetails>();
  const dealIdsByKey = new Map<string, string>();

  return {
    name: "memory",
    contacts,
    deals,
    async findOrCreateContact(details) {
      for (const [contactId, existing] of contacts) {
        const sameEmail = details.email !== null && existing.email === details.email;
        const samePhone = details.phone !== null && existing.phone === details.phone;
        if (sameEmail || samePhone) {
          contacts.set(contactId, fillMissing(existing, details));
          return { contactId, created: false };
        }
      }
      const contactId = `contact-${contacts.size + 1}`;
      contacts.set(contactId, details);
      return { contactId, created: true };
    },
    async createDeal(details) {
      const existingId = dealIdsByKey.get(details.idempotencyKey);
      if (existingId !== undefined) {
        return { dealId: existingId, url: null, created: false };
      }
      const dealId = `deal-${deals.size + 1}`;
      deals.set(dealId, details);
      dealIdsByKey.set(details.idempotencyKey, dealId);
      return { dealId, url: null, created: true };
    },
  };
}

function fillMissing(existing: ContactDetails, incoming: ContactDetails): ContactDetails {
  return {
    name: existing.name ?? incoming.name,
    email: existing.email ?? incoming.email,
    phone: existing.phone ?? incoming.phone,
    area: existing.area ?? incoming.area,
  };
}
