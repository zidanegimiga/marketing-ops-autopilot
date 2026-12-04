import {
  containsPhrase,
  countWords,
  figuresNotIn,
  hypeIn,
  linksIn,
  placeholdersIn,
  punctuationProblems,
} from "../../../shared/plain-text.ts";
import type { FeedbackItem } from "./feedback.ts";

export interface DraftedSupportReply {
  readonly body: string;
  // The numbers of the sources the reply relies on.
  readonly cited: readonly number[];
}

export interface ReplySource {
  readonly number: number;
  readonly body: string;
}

export interface ReplyCheckContext {
  readonly item: FeedbackItem;
  readonly sources: readonly ReplySource[];
}

// One rule about a drafted reply, answering its problems as short sentences
// the model can act on when asked again.
export type ReplyRule = (reply: DraftedSupportReply, context: ReplyCheckContext) => string[];

export const replyWords = { min: 40, max: 160 } as const;

// Words that commit money. A reply may use one only when a source it cites
// does, so the promise comes from a policy and not from the model.
const moneyPromises = [
  "refund",
  "refunded",
  "compensate",
  "compensation",
  "reimburse",
  "we will pay",
  "money back",
  "discount",
];

const lengthInRange: ReplyRule = ({ body }) => {
  const words = countWords(body);
  return words < replyWords.min || words > replyWords.max
    ? [`the reply has ${words} words; it needs ${replyWords.min} to ${replyWords.max}`]
    : [];
};

const citesOfferedSources: ReplyRule = ({ cited }, { sources }) => {
  const offered = new Set(sources.map(({ number }) => number));
  const unknown = cited.filter((number) => !offered.has(number));
  const problems = unknown.map(
    (number) => `it cites source ${number}, which was not offered; cite only the numbered sources`,
  );
  if (sources.length > 0 && cited.length === 0) {
    problems.push("it cites no source; name the sources the reply relies on");
  }
  return problems;
};

const figuresFromSources: ReplyRule = ({ body, cited }, { item, sources }) => {
  const known = [
    item.subject ?? "",
    item.text,
    item.customer.phone ?? "",
    ...sources.filter(({ number }) => cited.includes(number)).map((source) => source.body),
  ].join("\n");
  return figuresNotIn(body, known).map(
    (figure) =>
      `"${figure}" is not in a cited source or the customer's message; use only those figures`,
  );
};

const noLinks: ReplyRule = ({ body }) =>
  linksIn(body).map((link) => `it links to ${link}; leave links out`);

const noPlaceholders: ReplyRule = ({ body }) =>
  placeholdersIn(body).map(
    (placeholder) => `it has the placeholder ${placeholder}; write the real words`,
  );

const plainPunctuation: ReplyRule = ({ body }) => punctuationProblems(body);

const noHype: ReplyRule = ({ body }) =>
  hypeIn(body).map((phrase) => `it says "${phrase}", which is hype`);

const moneyOnlyFromPolicy: ReplyRule = ({ body, cited }, { sources }) => {
  const citedText = sources
    .filter(({ number }) => cited.includes(number))
    .map((source) => source.body)
    .join("\n");
  return moneyPromises
    .filter((phrase) => containsPhrase(body, phrase) && !containsPhrase(citedText, phrase))
    .map(
      (phrase) =>
        `it says "${phrase}", which no cited source covers; do not promise money in a first reply`,
    );
};

// A public reply never repeats the customer's contact details.
const privateDetailsStayPrivate: ReplyRule = ({ body }, { item }) => {
  if (item.kind !== "review") {
    return [];
  }
  const digits = (text: string) => text.replace(/\D/g, "");
  const problems: string[] = [];
  if (
    item.customer.email !== undefined &&
    body.toLowerCase().includes(item.customer.email.toLowerCase())
  ) {
    problems.push("it repeats the customer's email in a public reply; leave it out");
  }
  const phone = digits(item.customer.phone ?? "");
  if (phone.length >= 7 && digits(body).includes(phone.slice(-7))) {
    problems.push("it repeats the customer's phone number in a public reply; leave it out");
  }
  return problems;
};

export const replyRules: readonly ReplyRule[] = [
  lengthInRange,
  citesOfferedSources,
  figuresFromSources,
  noLinks,
  noPlaceholders,
  plainPunctuation,
  noHype,
  moneyOnlyFromPolicy,
  privateDetailsStayPrivate,
];

export function checkReply(
  reply: DraftedSupportReply,
  context: ReplyCheckContext,
  rules: readonly ReplyRule[] = replyRules,
): string[] {
  return rules.flatMap((rule) => rule(reply, context));
}
