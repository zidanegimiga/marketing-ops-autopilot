import { execFileSync } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { needsCredentials, readWorkflowId, toWorkflowFiles } from "./n8n-workflow-file.ts";

const usage = `Usage: pnpm n8n:import | pnpm n8n:export

import  loads every file in workflows/ into the running n8n and publishes the
        ones that need no n8n credentials.
export  writes every workflow in n8n back to workflows/, one file each, without
        the details that belong to this n8n instance.`;

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const workflowsDirectory = join(repositoryRoot, "workflows");

// Runs a command inside the n8n container.
function inN8n(environmentFile: string, ...command: string[]): string {
  return execFileSync(
    "docker",
    [
      "compose",
      "--file",
      join(repositoryRoot, "infra/docker-compose.yml"),
      "--env-file",
      environmentFile,
      "--profile",
      "n8n",
      "exec",
      "-T",
      "n8n",
      ...command,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
}

async function importWorkflows(environmentFile: string): Promise<void> {
  // The compose file mounts workflows/ into the container at /workflows.
  inN8n(environmentFile, "n8n", "import:workflow", "--separate", "--input=/workflows");
  const fileNames = (await readdir(workflowsDirectory)).filter((name) => name.endsWith(".json"));
  for (const fileName of fileNames) {
    const contents = await readFile(join(workflowsDirectory, fileName), "utf8");
    if (needsCredentials(contents)) {
      console.info(`Imported ${fileName}; add its credentials in n8n, then publish it there`);
      continue;
    }
    inN8n(environmentFile, "n8n", "publish:workflow", `--id=${readWorkflowId(contents)}`);
    console.info(`Imported and published ${fileName}`);
  }
}

async function exportWorkflows(environmentFile: string): Promise<void> {
  // n8n prints progress on standard output, so the export goes to a file first.
  const exportFile = "/tmp/workflows-export.json";
  inN8n(environmentFile, "n8n", "export:workflow", "--all", `--output=${exportFile}`);
  const files = toWorkflowFiles(JSON.parse(inN8n(environmentFile, "cat", exportFile)));
  inN8n(environmentFile, "rm", exportFile);
  for (const file of files) {
    await writeFile(join(workflowsDirectory, file.fileName), file.contents);
    console.info(`Exported workflows/${file.fileName}`);
  }
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "env-file": { type: "string", default: join(repositoryRoot, ".env") } },
  });
  const environmentFile = values["env-file"];
  switch (positionals[0]) {
    case "import":
      return importWorkflows(environmentFile);
    case "export":
      return exportWorkflows(environmentFile);
    default:
      console.error(usage);
      process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
