import { z } from "zod";
import type { WorkflowDefinition } from "../application/workflow-definition.ts";

const sampleLeadSchema = z.object({ email: z.email() });

export interface SampleCrm {
  createContact(email: string, idempotencyKey: string): Promise<{ contactId: string }>;
  createDeal(contactId: string, idempotencyKey: string): Promise<{ dealId: string }>;
}

// A two-step workflow shaped like lead follow-up, used to test the run log
// without any real integration.
export function createSampleWorkflow(
  crm: SampleCrm,
): WorkflowDefinition<z.infer<typeof sampleLeadSchema>> {
  return {
    name: "sample-lead",
    minutesSavedPerRun: 12,
    parseInput: (input) => sampleLeadSchema.parse(input),
    async execute(lead, steps) {
      const { contactId } = await steps.run("create-contact", (key) =>
        crm.createContact(lead.email, key),
      );
      await steps.run("create-deal", (key) => crm.createDeal(contactId, key));
    },
  };
}

export interface CountingCrm extends SampleCrm {
  readonly calls: string[];
  failDealsWith(error: unknown): void;
  stopFailing(): void;
}

export function createCountingCrm(): CountingCrm {
  const calls: string[] = [];
  let dealFailure: unknown;
  return {
    calls,
    failDealsWith: (error) => {
      dealFailure = error;
    },
    stopFailing: () => {
      dealFailure = undefined;
    },
    async createContact(email, idempotencyKey) {
      calls.push(`createContact ${email} ${idempotencyKey}`);
      return { contactId: `contact-${calls.length}` };
    },
    async createDeal(contactId, idempotencyKey) {
      calls.push(`createDeal ${contactId} ${idempotencyKey}`);
      if (dealFailure !== undefined) {
        throw dealFailure;
      }
      return { dealId: `deal-${calls.length}` };
    },
  };
}
