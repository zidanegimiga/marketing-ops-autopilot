import { brevoCampaigns } from "./brevo-export.ts";
import type { ExportFormat } from "./export-format.ts";
import { ga4TrafficAcquisition } from "./ga4-export.ts";
import { googleAdsCampaigns } from "./google-ads-export.ts";
import { hubspotContacts } from "./hubspot-export.ts";
import { metaAdsCampaigns } from "./meta-ads-export.ts";

// Every platform the report reads from an export, in the order they appear.
export const exportFormats: readonly ExportFormat[] = [
  ga4TrafficAcquisition,
  googleAdsCampaigns,
  metaAdsCampaigns,
  hubspotContacts,
  brevoCampaigns,
];
