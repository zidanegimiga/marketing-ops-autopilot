import {
  FeedbackNotFoundError,
  type FeedbackRepository,
} from "../../application/feedback-repository.ts";
import type { FeedbackRecord } from "../../domain/feedback-record.ts";

export function createInMemoryFeedbackRepository(): FeedbackRepository {
  const records = new Map<string, FeedbackRecord>();
  return {
    async save(record) {
      if (!records.has(record.id)) {
        records.set(record.id, { ...record, alert: null, response: null });
      }
    },
    async find(feedbackId) {
      return records.get(feedbackId);
    },
    async listReceivedBetween(from, to) {
      return [...records.values()]
        .filter(({ item }) => {
          const received = Date.parse(item.receivedAt);
          return received >= from.getTime() && received < to.getTime();
        })
        .sort(
          (first, second) => Date.parse(first.item.receivedAt) - Date.parse(second.item.receivedAt),
        );
    },
    async recordAlert(feedbackId, alert) {
      const record = records.get(feedbackId);
      if (record === undefined) {
        throw new FeedbackNotFoundError(feedbackId);
      }
      records.set(feedbackId, { ...record, alert });
    },
    async recordResponse(feedbackId, response) {
      const record = records.get(feedbackId);
      if (record === undefined) {
        throw new FeedbackNotFoundError(feedbackId);
      }
      if (record.response !== null) {
        return "already_responded";
      }
      records.set(feedbackId, { ...record, response });
      return "recorded";
    },
  };
}
