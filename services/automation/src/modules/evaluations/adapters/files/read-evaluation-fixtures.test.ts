import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FixtureFileError, readEvaluationFixtures } from "./read-evaluation-fixtures.ts";

const fixture = {
  evaluation: "area",
  threshold: 0.8,
  cases: [{ id: "karen", input: "leak in Karen", checks: [{ field: "area", equals: "Karen" }] }],
};

async function folderWith(files: Record<string, string>): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "evaluation-fixtures-"));
  for (const [name, contents] of Object.entries(files)) {
    await writeFile(join(directory, name), contents);
  }
  return directory;
}

describe("readEvaluationFixtures", () => {
  it("reads the JSON files in name order and skips other files", async () => {
    const directory = await folderWith({
      "b.json": JSON.stringify({ ...fixture, evaluation: "b" }),
      "a.json": JSON.stringify({ ...fixture, evaluation: "a" }),
      "notes.md": "not a fixture",
    });

    const fixtures = await readEvaluationFixtures(directory);

    expect(fixtures.map((item) => item.evaluation)).toEqual(["a", "b"]);
  });

  it("names the file and the problem when a fixture is invalid", async () => {
    const directory = await folderWith({
      "broken.json": JSON.stringify({ ...fixture, threshold: 80 }),
    });

    const reading = readEvaluationFixtures(directory);

    await expect(reading).rejects.toBeInstanceOf(FixtureFileError);
    await expect(reading).rejects.toThrow(
      /^broken\.json is not a valid evaluation fixture: threshold: /,
    );
  });

  it("names the file when it is not JSON", async () => {
    const directory = await folderWith({ "half.json": '{"evaluation":' });

    await expect(readEvaluationFixtures(directory)).rejects.toThrow(
      "half.json is not a valid evaluation fixture: the file is not valid JSON",
    );
  });
});
