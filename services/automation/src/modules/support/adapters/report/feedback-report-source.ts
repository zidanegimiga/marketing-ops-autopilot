import type { FeedbackSource } from "../../../reporting/application/feedback-source.ts";
import { addDays, isInWeek, localDate } from "../../../reporting/domain/report-week.ts";
import type { FeedbackRepository } from "../../application/feedback-repository.ts";
import { topicLabel } from "../../domain/feedback.ts";
import { minutesToFirstResponse } from "../../domain/feedback-record.ts";

// The stored feedback, as the weekly report reads it. An item belongs to the
// week of its arrival date in the business's time zone.
export function createFeedbackReportSource(
  feedback: FeedbackRepository,
  timeZone: string,
): FeedbackSource {
  return {
    async listFeedback(week) {
      // Wide enough for any time zone's midnight; the local date decides.
      const records = await feedback.listReceivedBetween(
        new Date(`${addDays(week.start, -1)}T00:00:00.000Z`),
        new Date(`${addDays(week.end, 2)}T00:00:00.000Z`),
      );
      return records
        .filter(({ item }) => isInWeek(localDate(new Date(item.receivedAt), timeZone), week))
        .map(({ item, classification, response }) => ({
          sentiment: classification.sentiment,
          topic: topicLabel(classification.topic),
          urgent: classification.urgent,
          minutesToFirstResponse: minutesToFirstResponse(item.receivedAt, response),
        }));
    },
  };
}
