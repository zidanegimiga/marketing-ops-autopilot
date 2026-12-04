import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readApprovedPosts } from "./read-approved-posts.ts";

const sampleFile = fileURLToPath(
  new URL("../../../../../../../fixtures/knowledge/approved-posts.json", import.meta.url),
);

describe("readApprovedPosts", () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "approved-posts-"));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it("reads the sample posts as approved post documents", async () => {
    const documents = await readApprovedPosts(sampleFile);

    expect(documents).toHaveLength(24);
    expect(documents[0]).toMatchObject({
      id: "long-rains-gutter-check",
      kind: "approved_post",
      title: "Clear your gutters before the long rains",
      metadata: { channel: "linkedin", topic: "gutters", approvedOn: "2026-02-16" },
    });
  });

  it("refuses two posts with the same id", async () => {
    const post = {
      id: "gutters",
      channel: "linkedin",
      topic: "gutters",
      approvedOn: "2026-02-16",
      title: "Gutters",
      body: "Clear them.",
    };
    const file = join(folder, "posts.json");
    writeFileSync(file, JSON.stringify([post, post]));

    await expect(readApprovedPosts(file)).rejects.toThrow("has two posts with the same id");
  });

  it("names the field that is wrong", async () => {
    const file = join(folder, "posts.json");
    writeFileSync(file, JSON.stringify([{ id: "Gutters Post", channel: "fax" }]));

    await expect(readApprovedPosts(file)).rejects.toThrow(
      "0.id is lowercase words joined by hyphens",
    );
  });
});
