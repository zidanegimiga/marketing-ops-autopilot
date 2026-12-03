import type { PropertyType, ServiceType } from "./lead-vocabulary.ts";
import type { AreaResolution } from "./service-area.ts";

export const leadSources = ["website_form", "google_ads", "meta_ads"] as const;

export type LeadSource = (typeof leadSources)[number];

export type LeadFlag =
  | "phone_unreadable"
  | "email_unreadable"
  | "no_area_given"
  | "area_unknown"
  | "outside_service_area";

// A lead as it moves through enrichment. Contact fields start as the sender
// wrote them and are replaced with normalised values along the way.
export interface Lead {
  readonly source: LeadSource;
  readonly message: string;
  readonly name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly areaText: string | null;
  readonly area: AreaResolution | null;
  readonly service: ServiceType;
  readonly propertyType: PropertyType;
  readonly urgent: boolean;
  readonly flags: readonly LeadFlag[];
}

export function withFlag(lead: Lead, flag: LeadFlag): Lead {
  return lead.flags.includes(flag) ? lead : { ...lead, flags: [...lead.flags, flag] };
}

export function isReachable(lead: Lead): boolean {
  return lead.phone !== null || lead.email !== null;
}
