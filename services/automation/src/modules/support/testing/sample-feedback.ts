import type { FeedbackItem } from "../domain/feedback.ts";

export const sampleReview: FeedbackItem = {
  kind: "review",
  source: "google",
  customer: { name: "Grace Wairimu" },
  rating: 2,
  text: "They fixed our roof in September and two months later the ceiling in the corridor is wet again. Nobody has called back.",
  receivedAt: "2026-12-07T08:00:00.000Z",
  reference: "https://reviews.example/halden/41",
};

export const sampleEmail: FeedbackItem = {
  kind: "support_email",
  source: "email",
  customer: { name: "Daniel Kiprop", email: "daniel.kiprop@example.com" },
  subject: "Invoice question",
  text: "Hello, my invoice still shows the KES 2,500 site visit fee, but we booked the work the week after the visit. Can you check?",
  receivedAt: "2026-12-07T09:30:00.000Z",
};

export const sampleSources = [
  {
    number: 1,
    id: "workmanship-warranty",
    kind: "policy" as const,
    title: "Workmanship warranty",
    body: "Every repair carries a 2 year warranty. A customer who reports a leak gets an inspection within 48 hours at no charge.",
  },
  {
    number: 2,
    id: "deposits-and-refunds",
    kind: "policy" as const,
    title: "Deposits, payments and refunds",
    body: "A deposit is refunded in full if the customer cancels at least 7 days before the start date.",
  },
];

// A reply of about the given number of words, ending with the given sentence.
export function replyText(words: number, lastSentence = ""): string {
  const filler = "Thank you for telling us about this and we are sorry it happened".split(" ");
  const extra = lastSentence === "" ? 0 : lastSentence.split(/\s+/).length;
  const body = Array.from(
    { length: Math.max(words - extra, 0) },
    (_, index) => filler[index % filler.length],
  );
  return [`${body.join(" ")}.`, lastSentence].filter((part) => part !== "").join(" ");
}
