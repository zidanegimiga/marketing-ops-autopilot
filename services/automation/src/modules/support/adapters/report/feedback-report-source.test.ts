import { describe, expect, it } from "vitest";
import { weekStarting } from "../../../reporting/domain/report-week.ts";
import { sampleRecord } from "../../testing/feedback-repository-contract.ts";
import { createInMemoryFeedbackRepository } from "../in-memory/in-memory-feedback-repository.ts";
import { createFeedbackReportSource } from "./feedback-report-source.ts";

describe("feedback report source", () => {
  it("lists the items that arrived in the week on the business's calendar", async () => {
    const feedback = createInMemoryFeedbackRepository();
    const arrivedAt = (id: string, receivedAt: string) =>
      feedback.save({ ...sampleRecord, id, item: { ...sampleRecord.item, receivedAt } });
    // Nairobi is three hours ahead of UTC.
    await arrivedAt("sunday-night-before", "2026-11-29T20:59:00.000Z");
    await arrivedAt("monday-first-thing", "2026-11-29T21:00:00.000Z");
    await arrivedAt("sunday-late", "2026-12-06T20:59:00.000Z");
    await arrivedAt("next-monday", "2026-12-06T21:00:00.000Z");
    await feedback.recordResponse("monday-first-thing", {
      kind: "marked_replied",
      respondedBy: "wanjiru",
      respondedAt: new Date("2026-11-29T23:16:00.000Z"),
      subject: null,
      body: null,
    });

    const listed = await createFeedbackReportSource(feedback, "Africa/Nairobi").listFeedback(
      weekStarting("2026-11-30"),
    );

    expect(listed).toEqual([
      {
        sentiment: "negative",
        topic: "Leak after work",
        urgent: false,
        minutesToFirstResponse: 136,
      },
      {
        sentiment: "negative",
        topic: "Leak after work",
        urgent: false,
        minutesToFirstResponse: null,
      },
    ]);
  });
});
