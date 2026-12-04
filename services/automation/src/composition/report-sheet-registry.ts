import type { ReportSheetConfiguration } from "../configuration/configuration-schema.ts";
import { createGoogleAccessToken } from "../modules/reporting/adapters/google-sheets/google-access-token.ts";
import { createGoogleReportSheet } from "../modules/reporting/adapters/google-sheets/google-report-sheet.ts";
import {
  createGoogleSheetsClient,
  type GoogleSheetsClient,
  sheetsScope,
} from "../modules/reporting/adapters/google-sheets/google-sheets-client.ts";
import { readServiceAccountKey } from "../modules/reporting/adapters/google-sheets/service-account-key.ts";
import { createNoReportSheet } from "../modules/reporting/adapters/none/no-report-sheet.ts";
import type { ReportSheet } from "../modules/reporting/application/report-sheet.ts";
import type { Clock } from "../shared/clock.ts";

export interface ReportSheetDependencies {
  readonly fetch: typeof fetch;
  readonly clock: Clock;
}

type ReportSheetFactories = {
  readonly [Adapter in ReportSheetConfiguration["adapter"]]: (
    configuration: Extract<ReportSheetConfiguration, { adapter: Adapter }>,
    dependencies: ReportSheetDependencies,
  ) => ReportSheet;
};

const reportSheetFactories: ReportSheetFactories = {
  none: () => createNoReportSheet(),
  google_sheets: (configuration, dependencies) =>
    createGoogleReportSheet(createGoogleSheetsClientFor(configuration, dependencies)),
};

export function createReportSheet(
  configuration: ReportSheetConfiguration,
  dependencies: ReportSheetDependencies,
): ReportSheet {
  const factory = reportSheetFactories[configuration.adapter] as (
    configuration: ReportSheetConfiguration,
    dependencies: ReportSheetDependencies,
  ) => ReportSheet;
  return factory(configuration, dependencies);
}

// The key file is read once, when the service starts, so a wrong path stops
// it there rather than on Monday morning.
export function createGoogleSheetsClientFor(
  configuration: Extract<ReportSheetConfiguration, { adapter: "google_sheets" }>,
  dependencies: ReportSheetDependencies,
): GoogleSheetsClient {
  const key = readServiceAccountKey(configuration.keyFile);
  const getAccessToken = createGoogleAccessToken(
    key,
    {
      scope: sheetsScope,
      timeoutMilliseconds: configuration.timeoutMilliseconds,
      clock: dependencies.clock,
    },
    dependencies.fetch,
  );
  return createGoogleSheetsClient(
    {
      spreadsheetId: configuration.spreadsheetId,
      clientEmail: key.clientEmail,
      timeoutMilliseconds: configuration.timeoutMilliseconds,
    },
    getAccessToken,
    dependencies.fetch,
  );
}
