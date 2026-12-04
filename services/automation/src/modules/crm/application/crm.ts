export interface ContactDetails {
  readonly name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly area: string | null;
}

export interface ContactResult {
  readonly contactId: string;
  readonly created: boolean;
}

export interface DealDetails {
  readonly contactId: string;
  readonly title: string;
  readonly grade: "hot" | "warm" | "cold";
  readonly score: number;
  readonly service: string;
  readonly assignedRep: string;
  // The step's idempotency key. The same key never creates a second deal.
  readonly idempotencyKey: string;
}

export interface DealResult {
  readonly dealId: string;
  // A link to the deal in the CRM, when the adapter can build one.
  readonly url: string | null;
  readonly created: boolean;
}

export interface CustomerLookup {
  readonly email: string | null;
  readonly phone: string | null;
}

export interface CustomerDeal {
  readonly name: string;
  // The stage as people read it, such as "Closed won".
  readonly stage: string;
  readonly amount: string | null;
  // Calendar dates, such as 2026-09-14.
  readonly createdOn: string | null;
  readonly closedOn: string | null;
}

// What the CRM knows about a customer: their record and their latest deals,
// newest first.
export interface CustomerHistory {
  readonly contactId: string;
  readonly name: string | null;
  readonly url: string | null;
  readonly deals: readonly CustomerDeal[];
}

// One port for every CRM. Adapters match contacts by email, then phone, and
// classify their errors as transient or permanent step failures.
export interface Crm {
  readonly name: string;
  findOrCreateContact(details: ContactDetails): Promise<ContactResult>;
  createDeal(details: DealDetails): Promise<DealResult>;
  // Matches by email, then phone, never by name. Null when neither matches.
  findCustomer(lookup: CustomerLookup): Promise<CustomerHistory | null>;
}
