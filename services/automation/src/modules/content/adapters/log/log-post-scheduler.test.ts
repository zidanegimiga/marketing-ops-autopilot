import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it } from "vitest";
import { createLogPostScheduler } from "./log-post-scheduler.ts";

describe("log post scheduler", () => {
  it("logs the post and returns an id made from the draft", async () => {
    const entries: unknown[] = [];
    const logger = {
      info: (entry: unknown) => entries.push(entry),
    } as unknown as FastifyBaseLogger;
    const scheduler = createLogPostScheduler(logger);

    const scheduled = await scheduler.schedule({
      draftId: "run-7-linkedin-1",
      channel: "linkedin",
      text: "Most homes need 125 mm gutters.",
      publishAt: new Date("2026-12-08T06:00:00.000Z"),
    });

    expect(scheduler.channels).toEqual(["linkedin"]);
    expect(scheduled).toEqual({ scheduler: "log", postId: "log:run-7-linkedin-1" });
    expect(entries).toEqual([
      {
        draftId: "run-7-linkedin-1",
        channel: "linkedin",
        publishAt: "2026-12-08T06:00:00.000Z",
        text: "Most homes need 125 mm gutters.",
      },
    ]);
  });
});
