import type { CrmConfiguration } from "../configuration/configuration-schema.ts";
import { createHubspotClient } from "../modules/crm/adapters/hubspot/hubspot-client.ts";
import { createHubspotCrm } from "../modules/crm/adapters/hubspot/hubspot-crm.ts";
import { createInMemoryCrm } from "../modules/crm/adapters/memory/in-memory-crm.ts";
import type { Crm } from "../modules/crm/application/crm.ts";

export interface CrmDependencies {
  readonly fetch: typeof fetch;
}

type CrmFactories = {
  readonly [Adapter in CrmConfiguration["adapter"]]: (
    configuration: Extract<CrmConfiguration, { adapter: Adapter }>,
    dependencies: CrmDependencies,
  ) => Crm;
};

const crmFactories: CrmFactories = {
  memory: () => createInMemoryCrm(),
  hubspot: (configuration, { fetch }) =>
    createHubspotCrm(createHubspotClient(configuration, fetch), configuration),
};

export function createCrm(configuration: CrmConfiguration, dependencies: CrmDependencies): Crm {
  // See the model registry for why the lookup is widened.
  const factory = crmFactories[configuration.adapter] as (
    configuration: CrmConfiguration,
    dependencies: CrmDependencies,
  ) => Crm;
  return factory(configuration, dependencies);
}
