import { z } from "zod";
import { createHubspotClient } from "../modules/crm/adapters/hubspot/hubspot-client.ts";
import { ensureHubspotDealProperties } from "../modules/crm/adapters/hubspot/hubspot-deal-properties.ts";

// Creates the custom deal properties the CRM adapter writes. Safe to run
// again: properties that already exist are left as they are.
const environmentSchema = z.object({
  HUBSPOT_ACCESS_TOKEN: z.string({ error: "HUBSPOT_ACCESS_TOKEN is not set in .env" }).min(1),
});

async function setUp(): Promise<void> {
  const { HUBSPOT_ACCESS_TOKEN } = environmentSchema.parse(process.env);
  const client = createHubspotClient(
    { accessToken: HUBSPOT_ACCESS_TOKEN, timeoutMilliseconds: 15_000 },
    fetch,
  );
  for (const { name, status } of await ensureHubspotDealProperties(client)) {
    console.info(`${name.padEnd(14)} ${status}`);
  }
}

setUp().catch((error: unknown) => {
  const message =
    error instanceof z.ZodError
      ? error.issues.map((issue) => issue.message).join("\n")
      : error instanceof Error
        ? error.message
        : String(error);
  console.error(message);
  process.exitCode = 1;
});
