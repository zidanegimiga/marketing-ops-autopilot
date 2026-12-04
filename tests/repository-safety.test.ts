import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const secretKeyPattern = /(PASSWORD|SECRET|TOKEN|API_KEY|PRIVATE_KEY|ENCRYPTION_KEY)/;

function readRepositoryFile(relativePath: string): string {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

function parseEnvironmentLines(contents: string): Array<{ key: string; value: string }> {
  return contents
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((line) => {
      const separatorIndex = line.indexOf("=");
      return { key: line.slice(0, separatorIndex), value: line.slice(separatorIndex + 1) };
    });
}

function isIgnoredByGit(relativePath: string): boolean {
  try {
    execFileSync("git", ["check-ignore", "--quiet", "--no-index", relativePath], {
      cwd: repositoryRoot,
    });
    return true;
  } catch {
    return false;
  }
}

describe(".env.example", () => {
  const entries = parseEnvironmentLines(readRepositoryFile(".env.example"));

  it("has at least one entry", () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it("leaves every secret empty", () => {
    const filledSecrets = entries.filter(
      ({ key, value }) => secretKeyPattern.test(key) && value !== "",
    );
    expect(filledSecrets).toEqual([]);
  });
});

describe(".gitignore", () => {
  it.each([".env", ".env.local", ".private/recording-notes.md", "node_modules/vitest"])(
    "ignores %s",
    (relativePath) => {
      expect(isIgnoredByGit(relativePath)).toBe(true);
    },
  );

  it("keeps .env.example tracked", () => {
    expect(isIgnoredByGit(".env.example")).toBe(false);
  });
});

describe("infra/docker-compose.yml", () => {
  const composeFile = readRepositoryFile("infra/docker-compose.yml");

  it("takes the Postgres password from the environment only", () => {
    expect(composeFile).toMatch(/POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:\?/);
  });

  it("binds every published port to localhost only", () => {
    const portBindings = composeFile.match(/^\s+- "[^"]*:\d+"$/gm) ?? [];

    expect(portBindings.length).toBeGreaterThanOrEqual(2);
    for (const binding of portBindings) {
      expect(binding.trim()).toMatch(/^- "127\.0\.0\.1:/);
    }
  });

  it("pins every image to a version", () => {
    const images = composeFile.match(/^\s+image: .+$/gm) ?? [];

    expect(images.length).toBeGreaterThanOrEqual(2);
    for (const image of images) {
      expect(image).not.toMatch(/:latest$|image: [^:]+$/);
    }
  });
});
