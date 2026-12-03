import type { LeadConfiguration } from "../configuration/configuration-schema.ts";
import {
  type RoutingStrategy,
  singleRepRouting,
  territoryRouting,
} from "../modules/leads/domain/lead-routing.ts";
import {
  type ScoringStrategy,
  urgentFirstScoring,
  weightedScoring,
} from "../modules/leads/domain/lead-scoring.ts";

// Every value LEAD_SCORING and LEAD_ROUTING accept needs an entry here, or
// this file does not compile.
const scoringStrategies: Readonly<Record<LeadConfiguration["scoring"], ScoringStrategy>> = {
  weighted: weightedScoring,
  "urgent-first": urgentFirstScoring,
};

const routingStrategies: Readonly<Record<LeadConfiguration["routing"], RoutingStrategy>> = {
  territory: territoryRouting,
  "single-rep": singleRepRouting,
};

export interface LeadStrategies {
  readonly scoring: ScoringStrategy;
  readonly routing: RoutingStrategy;
}

export function selectLeadStrategies(configuration: LeadConfiguration): LeadStrategies {
  return {
    scoring: scoringStrategies[configuration.scoring],
    routing: routingStrategies[configuration.routing],
  };
}
