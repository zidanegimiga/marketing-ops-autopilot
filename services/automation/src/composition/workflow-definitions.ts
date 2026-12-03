import { haldenSalesTeam } from "../modules/leads/adapters/static/halden-sales-team.ts";
import { haldenServiceAreas } from "../modules/leads/adapters/static/halden-service-areas.ts";
import { createLeadFollowUpWorkflow } from "../modules/leads/application/lead-follow-up-workflow.ts";
import { createReadEnquiry } from "../modules/leads/application/read-enquiry.ts";
import { createEnrichLead, leadEnrichmentHandlers } from "../modules/leads/domain/enrich-lead.ts";
import type { GenerateStructured } from "../modules/models/application/generate-structured.ts";
import type { WorkflowDefinition } from "../modules/runs/application/workflow-definition.ts";
import type { LeadStrategies } from "./lead-strategy-registry.ts";

export interface WorkflowDependencies {
  readonly generateStructured: GenerateStructured;
  readonly leadStrategies: LeadStrategies;
}

// The workflows the service runs. Each workflow module adds its definition
// here, built from the adapters it needs.
export function createWorkflowDefinitions({
  generateStructured,
  leadStrategies,
}: WorkflowDependencies): WorkflowDefinition[] {
  return [
    createLeadFollowUpWorkflow({
      readEnquiry: createReadEnquiry(generateStructured),
      enrichLead: createEnrichLead(leadEnrichmentHandlers(haldenServiceAreas)),
      scoring: leadStrategies.scoring,
      routing: leadStrategies.routing,
      team: haldenSalesTeam,
    }),
  ];
}
