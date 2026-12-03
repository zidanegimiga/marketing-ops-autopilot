export const serviceTypes = [
  "roof_repair",
  "roof_replacement",
  "storm_damage",
  "inspection",
  "gutters",
  "other",
] as const;

export type ServiceType = (typeof serviceTypes)[number];

export const propertyTypes = ["residential", "commercial", "unknown"] as const;

export type PropertyType = (typeof propertyTypes)[number];
