import type { Lead } from "../domain/lead.ts";

// A complete, ordinary lead. Tests override only the fields they are about.
export function buildLead(overrides: Partial<Lead> = {}): Lead {
  return {
    source: "website_form",
    message: "A few iron sheets near the chimney are rusted through. Please quote.",
    name: "Brian Mwangi",
    email: "brian.mwangi@example.com",
    phone: "+254721000318",
    areaText: "Kilimani",
    area: null,
    service: "roof_repair",
    propertyType: "residential",
    urgent: false,
    flags: [],
    ...overrides,
  };
}
