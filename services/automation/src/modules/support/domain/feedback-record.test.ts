import { describe, expect, it } from "vitest";
import { sampleReview } from "../testing/sample-feedback.ts";
import { minutesToFirstResponse } from "./feedback-record.ts";

describe("minutes to first response", () => {
  it("counts from the item arriving to the first response", () => {
    const response = {
      kind: "marked_replied" as const,
      respondedBy: "wanjiru",
      respondedAt: new Date("2026-12-07T10:15:30.000Z"),
      subject: null,
      body: null,
    };

    expect(minutesToFirstResponse(sampleReview.receivedAt, response)).toBe(136);
    expect(minutesToFirstResponse(sampleReview.receivedAt, null)).toBeNull();
  });
});
