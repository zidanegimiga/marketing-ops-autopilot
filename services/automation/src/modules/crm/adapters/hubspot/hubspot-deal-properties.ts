import type { HubspotClient } from "./hubspot-client.ts";

// Custom deal properties the CRM adapter writes. HubSpot rejects a deal that
// names a property it does not have, so these must exist before the first run.
export const hubspotDealProperties = [
  {
    name: "autopilot_key",
    label: "Autopilot key",
    description: "Set by the automation service so a retried step never creates a second deal.",
    type: "string",
    fieldType: "text",
  },
  {
    name: "lead_grade",
    label: "Lead grade",
    type: "enumeration",
    fieldType: "select",
    options: [
      { label: "Hot", value: "hot", displayOrder: 0 },
      { label: "Warm", value: "warm", displayOrder: 1 },
      { label: "Cold", value: "cold", displayOrder: 2 },
    ],
  },
  { name: "lead_score", label: "Lead score", type: "number", fieldType: "number" },
  { name: "lead_service", label: "Lead service", type: "string", fieldType: "text" },
  { name: "assigned_rep", label: "Assigned rep", type: "string", fieldType: "text" },
] as const;

export interface PropertySetupResult {
  readonly name: string;
  readonly status: "created" | "already exists";
}

// Creates each property, treating "already exists" as success, so it can be
// run again after someone changes or deletes a property in HubSpot.
export async function ensureHubspotDealProperties(
  client: HubspotClient,
): Promise<PropertySetupResult[]> {
  const results: PropertySetupResult[] = [];
  for (const property of hubspotDealProperties) {
    const { status } = await client.request(
      "POST",
      "/crm/v3/properties/deals",
      { groupName: "dealinformation", ...property },
      [409],
    );
    results.push({ name: property.name, status: status === 409 ? "already exists" : "created" });
  }
  return results;
}
