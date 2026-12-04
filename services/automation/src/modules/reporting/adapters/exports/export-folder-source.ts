import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { permanentFailure } from "../../../runs/domain/step-failure.ts";
import type { MarketingSource } from "../../application/marketing-source.ts";
import type { ReportWeek } from "../../domain/report-week.ts";
import type { ExportFormat } from "./export-format.ts";
import { ExportProblem } from "./export-problem.ts";

export type ReadText = (path: string) => Promise<string>;

const readUtf8: ReadText = (path) => readFile(path, "utf8");

// Reads one platform's export from the week's folder: <folder>/<Monday>/<file>.
// A missing or unreadable export fails for good: waiting will not fix it, but
// dropping in the right file and resending the run will.
export function createExportFolderSource(
  folder: string,
  format: ExportFormat,
  readText: ReadText = readUtf8,
): MarketingSource {
  return {
    name: format.platform,
    async measure(week: ReportWeek) {
      const path = join(folder, week.start, format.fileName);
      let contents: string;
      try {
        contents = await readText(path);
      } catch (error) {
        throw permanentFailure(
          `No ${format.platform} export for the week of ${week.start}: expected ${path}`,
          error,
        );
      }
      try {
        return format.read(contents, week);
      } catch (error) {
        if (error instanceof ExportProblem) {
          throw permanentFailure(
            `The ${format.platform} export ${path} cannot be used: ${error.message}`,
          );
        }
        throw error;
      }
    },
  };
}
