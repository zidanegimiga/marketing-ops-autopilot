import { z } from "zod";
import type {
  GenerateStructured,
  StructuredResult,
} from "../../models/application/generate-structured.ts";
import { propertyTypes, serviceTypes } from "../domain/lead-vocabulary.ts";

export const enquirySchema = z.object({
  name: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  area: z.string().nullable(),
  service: z.enum(serviceTypes),
  propertyType: z.enum(propertyTypes),
  urgent: z.boolean(),
});

export type Enquiry = z.infer<typeof enquirySchema>;

export type ReadEnquiry = (message: string) => Promise<StructuredResult<Enquiry>>;

const instructions = `You read enquiries sent to Halden Roofing & Exteriors, a roofing and gutter company in Nairobi, Kenya.
Return the sender's details as JSON.
- name: the sender's full name as written, or null.
- email and phone: as written in the message, or null. Do not invent or reformat them.
- area: the estate, neighbourhood or town where the work is, such as Kilimani or Ruaka, or null.
- service: one of
  roof_repair: leaks, rust, loose or broken sheets or tiles, with no storm named as the cause.
  roof_replacement: a new roof or a change of roofing material.
  storm_damage: damage the sender says a storm, wind, hail or fallen tree caused.
  inspection: a check or report on a roof, including before a sale.
  gutters: gutters and downpipes.
  other: anything else, such as solar panels or skylights.
- propertyType: commercial for businesses, warehouses, offices, schools, churches, hotels and
  apartment blocks managed for a landlord; residential for homes the sender lives in or lets;
  unknown when the message does not say.
- urgent: false unless water is coming in now, the roof is open, or the sender asks for someone today.
  A request for a quote or a visit is not urgent.`;

// The first step of lead follow-up: turns a free-text enquiry into fields the
// rest of the workflow can route on. Cleaning and checking the values is the
// enrichment step's job.
export function createReadEnquiry(generateStructured: GenerateStructured): ReadEnquiry {
  return (message) =>
    generateStructured({ system: instructions, prompt: message, schema: enquirySchema });
}
