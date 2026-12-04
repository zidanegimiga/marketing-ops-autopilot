import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { MarketingDataConfiguration } from "../configuration/configuration-schema.ts";
import { createExportFolderSource } from "../modules/reporting/adapters/exports/export-folder-source.ts";
import { exportFormats } from "../modules/reporting/adapters/exports/export-formats.ts";
import type { MarketingSource } from "../modules/reporting/application/marketing-source.ts";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));

type MarketingSourceFactories = {
  readonly [Adapter in MarketingDataConfiguration["adapter"]]: (
    configuration: Extract<MarketingDataConfiguration, { adapter: Adapter }>,
  ) => MarketingSource[];
};

const marketingSourceFactories: MarketingSourceFactories = {
  // One source per platform, each reading its own export.
  exports: ({ directory }) => {
    const folder = isAbsolute(directory) ? directory : resolve(repositoryRoot, directory);
    return exportFormats.map((format) => createExportFolderSource(folder, format));
  },
};

export function createMarketingSources(
  configuration: MarketingDataConfiguration,
): MarketingSource[] {
  return marketingSourceFactories[configuration.adapter](configuration);
}
