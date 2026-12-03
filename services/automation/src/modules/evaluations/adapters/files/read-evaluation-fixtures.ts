import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type EvaluationFixture,
  evaluationFixtureSchema,
} from "../../application/evaluation-fixture.ts";

export class FixtureFileError extends Error {
  constructor(fileName: string, problems: readonly string[]) {
    super(`${fileName} is not a valid evaluation fixture: ${problems.join("; ")}`);
    this.name = "FixtureFileError";
  }
}

// Reads every .json file in the folder, sorted by name so runs print in a
// stable order.
export async function readEvaluationFixtures(
  directory: string,
): Promise<readonly EvaluationFixture[]> {
  const fileNames = (await readdir(directory)).filter((name) => name.endsWith(".json")).sort();

  return Promise.all(
    fileNames.map(async (fileName) => {
      const text = await readFile(join(directory, fileName), "utf8");
      let contents: unknown;
      try {
        contents = JSON.parse(text);
      } catch {
        throw new FixtureFileError(fileName, ["the file is not valid JSON"]);
      }
      const parsed = evaluationFixtureSchema.safeParse(contents);
      if (!parsed.success) {
        throw new FixtureFileError(
          fileName,
          parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
        );
      }
      return parsed.data;
    }),
  );
}
