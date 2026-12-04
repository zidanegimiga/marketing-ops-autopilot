import { z } from "zod";

// What n8n needs to recreate a workflow on another instance. Everything else
// in an export (timestamps, version ids, the owning project) belongs to the
// instance it came from and only adds noise to a diff.
const portableWorkflowSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9]{16}$/, { error: "n8n workflow ids are 16 letters or digits" }),
  name: z.string().min(1),
  nodes: z.array(z.record(z.string(), z.unknown())),
  connections: z.record(z.string(), z.unknown()),
  settings: z.record(z.string(), z.unknown()).default({}),
});

export type PortableWorkflow = z.infer<typeof portableWorkflowSchema>;

export interface WorkflowFile {
  readonly fileName: string;
  readonly contents: string;
}

// n8n exports one object or an array of them, depending on the flags.
export function toWorkflowFiles(exported: unknown): WorkflowFile[] {
  const workflows = Array.isArray(exported) ? exported : [exported];
  return workflows.map((workflow) => {
    const portable = portableWorkflowSchema.parse(workflow);
    return {
      fileName: `${fileNameFor(portable.name)}.json`,
      contents: `${JSON.stringify(portable, null, 2)}\n`,
    };
  });
}

export function readWorkflowId(contents: string): string {
  return portableWorkflowSchema.parse(JSON.parse(contents)).id;
}

// A workflow with a node that uses n8n credentials, such as a mailbox or a
// Google account. It cannot be published until those credentials are added in
// n8n, so the import leaves it for the owner to publish.
export function needsCredentials(contents: string): boolean {
  return portableWorkflowSchema
    .parse(JSON.parse(contents))
    .nodes.some((node) => node.credentials !== undefined && node.disabled !== true);
}

function fileNameFor(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
