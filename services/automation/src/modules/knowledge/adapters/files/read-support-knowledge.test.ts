import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readSupportKnowledge } from "./read-support-knowledge.ts";

const sampleFile = fileURLToPath(
  new URL("../../../../../../../fixtures/knowledge/support.json", import.meta.url),
);

describe("readSupportKnowledge", () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "support-knowledge-"));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it("reads the sample policies, FAQs and past replies with their topics", async () => {
    const documents = await readSupportKnowledge(sampleFile);

    expect(new Set(documents.map(({ kind }) => kind))).toEqual(
      new Set(["policy", "faq", "past_reply"]),
    );
    expect(documents[0]).toMatchObject({
      id: "workmanship-warranty",
      kind: "policy",
      title: "Workmanship warranty",
      metadata: { topic: "warranty" },
    });
  });

  it("refuses two documents with the same id and names a wrong field", async () => {
    const document = { id: "warranty", kind: "policy", topic: "warranty", title: "W", body: "B" };
    const duplicated = join(folder, "duplicated.json");
    const wrongKind = join(folder, "wrong-kind.json");
    writeFileSync(duplicated, JSON.stringify([document, document]));
    writeFileSync(wrongKind, JSON.stringify([{ ...document, kind: "memo" }]));

    await expect(readSupportKnowledge(duplicated)).rejects.toThrow(
      "has two documents with the same id",
    );
    await expect(readSupportKnowledge(wrongKind)).rejects.toThrow("0.kind");
  });
});
