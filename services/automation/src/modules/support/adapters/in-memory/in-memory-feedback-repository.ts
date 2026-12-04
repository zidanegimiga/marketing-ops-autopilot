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
        records.set(record.id, { ...record, alert: null });
      }
    },
    async find(feedbackId) {
      return records.get(feedbackId);
    },
    async recordAlert(feedbackId, alert) {
      const record = records.get(feedbackId);
      if (record === undefined) {
        throw new FeedbackNotFoundError(feedbackId);
      }
      records.set(feedbackId, { ...record, alert });
    },
  };
}
