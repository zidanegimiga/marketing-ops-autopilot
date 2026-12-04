import type { CustomerHistory } from "../../crm/application/crm.ts";
import type { TeamMessage, TeamMessageLink } from "../../team-chat/application/team-chat.ts";
import type { Classification, FeedbackItem } from "../domain/feedback.ts";
import type { StoredReply } from "../domain/feedback-record.ts";
import { feedbackActions } from "./feedback-actions.ts";

export const triageFeedbackWorkflow = "triage-feedback";

export interface FeedbackAlertContent {
  readonly feedbackId: string;
  readonly item: FeedbackItem;
  readonly classification: Classification;
  readonly corrections: readonly string[];
  readonly reply: StoredReply;
  // Undefined when the item had no email or phone to look up.
  readonly customer: CustomerHistory | null | undefined;
  readonly timeZone: string;
}

const sourceNames = { google: "Google", facebook: "Facebook", email: "Email" } as const;

const kindNames = { policy: "policy", faq: "FAQ", past_reply: "past reply", approved_post: "post" };

// The message for the support channel: what came in and how it was read,
// the customer's history, and the drafted reply with the sources behind it.
export function feedbackAlert({
  feedbackId,
  item,
  classification,
  corrections,
  reply,
  customer,
  timeZone,
}: FeedbackAlertContent): TeamMessage {
  const what =
    item.kind === "review"
      ? `${describeSentiment(classification)} ${sourceNames[item.source]} review${item.rating === undefined ? "" : `, ${item.rating} ${item.rating === 1 ? "star" : "stars"}`}`
      : `Support email: ${item.subject ?? "no subject"}`;
  const headline = classification.urgent ? `Urgent: ${what}` : what;
  const links: TeamMessageLink[] = [
    ...(item.reference === undefined ? [] : [{ label: "Open the review", url: item.reference }]),
    ...(customer?.url ? [{ label: "Open in HubSpot", url: customer.url }] : []),
  ];
  return {
    summary: `${headline}: ${classification.summary}`,
    headline,
    fields: [
      { label: "Customer", value: item.customer.name ?? "Not given" },
      { label: "Topic", value: topicName(classification.topic) },
      { label: "Received", value: describeTime(new Date(item.receivedAt), timeZone) },
    ],
    sections: [
      { text: classification.summary },
      { text: item.text, quoted: true },
      ...(corrections.length === 0
        ? []
        : [{ text: `Read as ${classification.sentiment} because ${corrections.join(", and ")}.` }]),
      { title: "In HubSpot", text: describeCustomer(item, customer) },
      ...describeReply(item, reply),
    ],
    links,
    actions: feedbackActions({ id: feedbackId, item, reply }),
  };
}

function describeSentiment({ sentiment }: Classification): string {
  return sentiment === "negative" ? "Negative" : sentiment === "positive" ? "Positive" : "Neutral";
}

function topicName(topic: string): string {
  const words = topic.replaceAll("_", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

function describeCustomer(
  item: FeedbackItem,
  customer: CustomerHistory | null | undefined,
): string {
  if (customer === undefined) {
    return "No email or phone to look up; search HubSpot by name if needed.";
  }
  if (customer === null) {
    return `No contact with ${[item.customer.email, item.customer.phone].filter(Boolean).join(" or ")}.`;
  }
  const name = customer.name ?? "The contact";
  if (customer.deals.length === 0) {
    return `${name}, no deals.`;
  }
  return [
    `${name}, ${customer.deals.length === 1 ? "1 deal" : `${customer.deals.length} deals`}:`,
    ...customer.deals.map((deal) =>
      [
        `- ${deal.name}: ${deal.stage}`,
        deal.amount === null ? null : `KES ${Number(deal.amount).toLocaleString("en-US")}`,
        deal.closedOn === null ? null : `closed ${deal.closedOn}`,
      ]
        .filter((part) => part !== null)
        .join(", "),
    ),
  ].join("\n");
}

function describeReply(item: FeedbackItem, reply: StoredReply) {
  if (reply.status === "not_needed") {
    return [];
  }
  if (reply.status === "withheld") {
    return [
      {
        title: "No reply drafted",
        text: [
          "The draft did not pass the checks, so it needs writing by hand:",
          ...reply.problems.map((problem) => `- ${problem}`),
        ].join("\n"),
      },
    ];
  }
  return [
    {
      title: item.kind === "review" ? "Drafted public reply" : "Drafted email reply",
      text: reply.body,
      quoted: true,
    },
    {
      text:
        reply.sources.length === 0
          ? "Based on: no sources."
          : `Based on: ${reply.sources.map(({ title, kind }) => `${title} (${kindNames[kind]})`).join(", ")}.`,
    },
  ];
}

// Such as "Monday 7 December at 11:00".
function describeTime(instant: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(instant);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
  return `${day} at ${time}`;
}
