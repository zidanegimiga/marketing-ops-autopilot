import { describe, expect, it } from "vitest";
import { needsCredentials, readWorkflowId, toWorkflowFiles } from "./n8n-workflow-file.ts";

const exported = {
  updatedAt: "2026-12-04T04:49:49.092Z",
  id: "leadFollowUpFlow",
  name: "Lead follow-up",
  active: true,
  nodes: [{ name: "Website form", type: "n8n-nodes-base.webhook" }],
  connections: {},
  settings: { executionOrder: "v1" },
  versionId: "664bafc2-0e4c-411d-b7eb-937bce64fd07",
  shared: [{ projectId: "emrrbTnJ7EwvvDI2" }],
};

describe("toWorkflowFiles", () => {
  it("keeps what another n8n needs and drops what belongs to this one", () => {
    const [file] = toWorkflowFiles([exported]);

    expect(file?.fileName).toBe("lead-follow-up.json");
    expect(JSON.parse(file?.contents ?? "")).toEqual({
      id: "leadFollowUpFlow",
      name: "Lead follow-up",
      nodes: [{ name: "Website form", type: "n8n-nodes-base.webhook" }],
      connections: {},
      settings: { executionOrder: "v1" },
    });
  });

  it("accepts a single exported workflow and ends the file with a newline", () => {
    expect(toWorkflowFiles(exported)[0]?.contents.endsWith("}\n")).toBe(true);
  });

  it("refuses a workflow without a usable id", () => {
    expect(() => toWorkflowFiles({ ...exported, id: "lead-follow-up" })).toThrow();
  });
});

describe("readWorkflowId", () => {
  it("reads the id from a workflow file", () => {
    expect(readWorkflowId(JSON.stringify(exported))).toBe("leadFollowUpFlow");
  });
});

describe("needsCredentials", () => {
  const withNode = (node: Record<string, unknown>) =>
    JSON.stringify({ ...exported, nodes: [...exported.nodes, node] });
  const mailbox = {
    name: "New support email",
    type: "n8n-nodes-base.emailReadImap",
    credentials: { imap: { id: "supportInboxImap", name: "Support inbox" } },
  };

  it("is true when a node uses n8n credentials", () => {
    expect(needsCredentials(withNode(mailbox))).toBe(true);
  });

  it("is false for a workflow that signs with environment secrets only", () => {
    expect(needsCredentials(JSON.stringify(exported))).toBe(false);
    expect(needsCredentials(withNode({ ...mailbox, disabled: true }))).toBe(false);
  });
});
