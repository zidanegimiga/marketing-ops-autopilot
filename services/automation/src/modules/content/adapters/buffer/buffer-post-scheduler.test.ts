import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import { createBufferPostScheduler } from "./buffer-post-scheduler.ts";

const settings = {
  apiKey: "test-buffer-key",
  channelIds: { linkedin: "linkedin-channel-1" },
  timeoutMilliseconds: 15_000,
};

const post = {
  draftId: "run-7-linkedin-1",
  channel: "linkedin" as const,
  text: "Most homes need 125 mm gutters.",
  publishAt: new Date("2026-12-08T06:00:00.000Z"),
};

function bufferAnswering(status: number, body: unknown) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
    });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { scheduler: createBufferPostScheduler(settings, fetchFunction), calls };
}

async function failureOf(promise: Promise<unknown>): Promise<StepFailure> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof StepFailure) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a StepFailure");
}

describe("Buffer post scheduler", () => {
  it("creates a post for the channel's Buffer channel at the given time", async () => {
    const { scheduler, calls } = bufferAnswering(200, {
      data: { createPost: { __typename: "PostActionSuccess", post: { id: "post-41" } } },
    });

    const scheduled = await scheduler.schedule(post);

    expect(scheduled).toEqual({ scheduler: "buffer", postId: "post-41" });
    expect(scheduler.channels).toEqual(["linkedin"]);
    expect(calls).toEqual([
      {
        url: "https://api.buffer.com",
        headers: expect.objectContaining({ authorization: "Bearer test-buffer-key" }),
        body: {
          query: expect.stringContaining("createPost(input: $input)"),
          variables: {
            input: {
              channelId: "linkedin-channel-1",
              text: "Most homes need 125 mm gutters.",
              schedulingType: "automatic",
              mode: "customScheduled",
              dueAt: "2026-12-08T06:00:00.000Z",
              assets: [],
              needsApproval: false,
            },
          },
        },
      },
    ]);
  });

  it.each([
    [
      "a rejected key",
      401,
      { errors: [{ message: "Unauthorized" }] },
      "permanent",
      "Buffer rejected the API key. Check BUFFER_API_KEY",
    ],
    [
      "a mutation error",
      200,
      { data: { createPost: { __typename: "LimitReachedError", message: "Queue is full" } } },
      "permanent",
      "Buffer refused the post: Queue is full",
    ],
    [
      "an invalid query",
      200,
      { errors: [{ message: "Unknown field", extensions: { code: "GRAPHQL_VALIDATION_FAILED" } }] },
      "permanent",
      "Buffer refused the post: Unknown field",
    ],
    [
      "a rate limit in the answer",
      200,
      { errors: [{ message: "Too many", extensions: { code: "RATE_LIMIT_EXCEEDED" } }] },
      "transient",
      "Buffer refused the post: Too many",
    ],
    ["a rate limit status", 429, {}, "transient", "Buffer answered 429"],
    ["a server error", 503, {}, "transient", "Buffer answered 503"],
    [
      "an unexpected answer",
      200,
      { data: null },
      "permanent",
      "Buffer refused the post: no post in a missing answer",
    ],
  ])("fails on %s", async (_case, status, body, kind, message) => {
    const { scheduler } = bufferAnswering(status, body);

    const failure = await failureOf(scheduler.schedule(post));

    expect({ kind: failure.kind, message: failure.message }).toEqual({ kind, message });
    expect(failure.message).not.toContain("test-buffer-key");
  });

  it("refuses a channel it has no Buffer channel for", async () => {
    const { scheduler, calls } = bufferAnswering(200, {});

    const failure = await failureOf(scheduler.schedule({ ...post, channel: "newsletter" }));

    expect(failure.message).toBe("No Buffer channel is set up for newsletter");
    expect(calls).toEqual([]);
  });

  it("tries again when Buffer cannot be reached, but not after a timeout", async () => {
    const unreachable = createBufferPostScheduler(settings, (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch);
    const timedOut = createBufferPostScheduler(settings, (async () => {
      throw new DOMException("The operation timed out", "TimeoutError");
    }) as typeof fetch);

    const notReached = await failureOf(unreachable.schedule(post));
    const noAnswer = await failureOf(timedOut.schedule(post));

    expect(notReached.kind).toBe("transient");
    expect(noAnswer.kind).toBe("permanent");
    expect(noAnswer.message).toContain("Check the Buffer queue before resending");
  });
});
