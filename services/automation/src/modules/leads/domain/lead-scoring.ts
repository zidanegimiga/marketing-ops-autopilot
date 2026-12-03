import { isReachable, type Lead } from "./lead.ts";
import type { ServiceType } from "./lead-vocabulary.ts";

export type LeadGrade = "hot" | "warm" | "cold";

export interface LeadScore {
  readonly strategy: string;
  readonly points: number;
  readonly grade: LeadGrade;
  readonly reasons: readonly string[];
}

export interface ScoringStrategy {
  readonly name: string;
  score(lead: Lead): LeadScore;
}

const servicePoints: Readonly<Record<ServiceType, number>> = {
  roof_replacement: 30,
  storm_damage: 30,
  roof_repair: 20,
  inspection: 15,
  gutters: 10,
  other: 0,
};

const hotFrom = 60;
const warmFrom = 35;

export function gradeFor(points: number): LeadGrade {
  if (points >= hotFrom) {
    return "hot";
  }
  return points >= warmFrom ? "warm" : "cold";
}

// Points for what the job is worth and how likely it is to close. Every
// point comes with a reason, so the rep can see why a lead is hot.
export const weightedScoring: ScoringStrategy = {
  name: "weighted",
  score(lead) {
    const parts: Array<[number, string]> = [
      [servicePoints[lead.service], `service ${lead.service.replace("_", " ")}`],
    ];
    if (lead.urgent) parts.push([25, "urgent"]);
    if (lead.phone !== null) parts.push([15, "phone number given"]);
    if (lead.email !== null) parts.push([5, "email given"]);
    if (lead.propertyType === "commercial") parts.push([10, "commercial property"]);
    if (lead.area?.status === "in-area") parts.push([15, `in the ${lead.area.zone} territory`]);
    if (lead.area?.status === "outside")
      parts.push([-40, `outside the service area (${lead.area.name})`]);

    const points = parts.reduce((total, [value]) => total + value, 0);
    return {
      strategy: "weighted",
      points,
      grade: gradeFor(points),
      reasons: parts
        .filter(([value]) => value !== 0)
        .map(([value, reason]) => `${reason} ${signed(value)}`),
    };
  },
};

// Water coming in now beats everything else: an urgent lead that can be
// reached and is inside the service area is always hot.
export const urgentFirstScoring: ScoringStrategy = {
  name: "urgent-first",
  score(lead) {
    const weighted = weightedScoring.score(lead);
    const urgentAndServiceable =
      lead.urgent && isReachable(lead) && lead.area?.status !== "outside";
    return urgentAndServiceable && weighted.grade !== "hot"
      ? {
          ...weighted,
          strategy: "urgent-first",
          grade: "hot",
          reasons: [...weighted.reasons, "urgent leads are always hot"],
        }
      : { ...weighted, strategy: "urgent-first" };
  },
};

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}
