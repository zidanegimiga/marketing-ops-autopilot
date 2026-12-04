import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import type { AcceptRunRequest } from "../../runs/application/accept-run.ts";
import { createInMemoryLeadReplyRepository } from "../adapters/in-memory/in-memory-lead-reply-repository.ts";
import { sampleAlert, sampleReply } from "../testing/lead-reply-repository-contract.ts";
import { createSweepDueReplies } from "./sweep-due-replies.ts";
import { createReplyTracking } from "./track-replies.ts";

const savedAt = new Date("2026-12-07T08:00:00.000Z");

async function setUp() {
  const repository = createInMemoryLeadReplyRepository();
  const tracking = createReplyTracking({
    repository,
    clock: createFixedClock(savedAt),
    escalationMinutes: 120,
  });
  const { createdAt: _createdAt, escalationDueAt: _due, ...draft } = sampleReply;
  await tracking.record(draft);
  await tracking.rememberAlert(sampleReply.id, sampleAlert);
  const accepted: AcceptRunRequest[] = [];
  const sweepAt = (now: string, duplicate = false) =>
    createSweepDueReplies({
      repository,
      clock: createFixedClock(new Date(now)),
      acceptRun: async (request) => {
        accepted.push(request);
        return { runId: "run-3", status: "running", duplicate };
      },
    })();
  return { repository, accepted, sweepAt };
}

describe("sweeping due replies", () => {
  it("saves the reply due the configured minutes after it was recorded", async () => {
    const { repository } = await setUp();

    expect(await repository.find(sampleReply.id)).toMatchObject({
      createdAt: savedAt,
      escalationDueAt: new Date("2026-12-07T10:00:00.000Z"),
      alert: sampleAlert,
    });
  });

  it("accepts nothing before the due time", async () => {
    const { accepted, sweepAt } = await setUp();

    expect(await sweepAt("2026-12-07T09:59:59.000Z")).toBe(0);
    expect(accepted).toEqual([]);
  });

  it("accepts one escalation run per due reply, keyed by the reply", async () => {
    const { accepted, sweepAt } = await setUp();

    expect(await sweepAt("2026-12-07T10:00:00.000Z")).toBe(1);
    expect(accepted).toEqual([
      {
        workflow: "escalate-lead-reply",
        triggerKey: `escalate:${sampleReply.id}`,
        input: { replyId: sampleReply.id },
      },
    ]);
  });

  it("does not count a run that was already accepted", async () => {
    const { sweepAt } = await setUp();

    expect(await sweepAt("2026-12-07T10:05:00.000Z", true)).toBe(0);
  });
});
