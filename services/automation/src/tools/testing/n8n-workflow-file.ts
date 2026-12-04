import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// An n8n workflow as exported to workflows/. Its Code nodes are run in tests
// with the same inputs n8n gives them.
export interface WorkflowNode {
  readonly name: string;
  readonly type: string;
  readonly parameters: Record<string, unknown>;
  readonly credentials?: unknown;
}

export interface WorkflowFile {
  readonly nodes: WorkflowNode[];
  readonly connections: Record<string, unknown>;
}

export type Item = { json: Record<string, unknown> };

export interface CodeNodeOptions {
  readonly env: Record<string, string>;
  // The exact request bytes a Webhook node with the Raw Body option keeps.
  readonly rawBody?: string;
  // n8n's $now, a Luxon date in the instance's time zone.
  readonly now?: { toFormat(format: string): string };
}

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

export function readWorkflowFile(fileName: string): WorkflowFile {
  return JSON.parse(
    readFileSync(new URL(`../../../../../workflows/${fileName}`, import.meta.url), "utf8"),
  );
}

export function findNode(workflow: WorkflowFile, name: string): WorkflowNode {
  const found = workflow.nodes.find((candidate) => candidate.name === name);
  if (found === undefined) {
    throw new Error(`The workflow has no node named "${name}"`);
  }
  return found;
}

export async function runCodeNode(
  workflow: WorkflowFile,
  name: string,
  input: Item,
  options: CodeNodeOptions,
): Promise<Item["json"]> {
  const run = new AsyncFunction(
    "$input",
    "$env",
    "$now",
    "require",
    String(findNode(workflow, name).parameters.jsCode),
  );
  const context = {
    helpers: { getBinaryDataBuffer: async () => Buffer.from(options.rawBody ?? "") },
  };
  const output: Item[] = await run.call(
    context,
    { first: () => input },
    options.env,
    options.now,
    createRequire(import.meta.url),
  );
  return output[0]?.json ?? {};
}
