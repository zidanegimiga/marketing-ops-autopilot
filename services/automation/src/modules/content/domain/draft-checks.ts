import {
  comparableAddress,
  countWords,
  figuresNotIn,
  hypeIn,
  linksIn,
  placeholdersIn,
  punctuationProblems,
  withoutTrailingSlash,
} from "../../../shared/plain-text.ts";
import type { ChannelBrief } from "./channel-brief.ts";
import type { ContentSource } from "./content-source.ts";

export interface DraftText {
  readonly title: string;
  readonly body: string;
}

export interface DraftCheckContext {
  readonly source: ContentSource;
  readonly brief: ChannelBrief;
}

// One rule about a draft. It answers its problems, each a short sentence the
// model can act on when asked again, or none.
export type DraftRule = (draft: DraftText, context: DraftCheckContext) => string[];

const lengthInRange: DraftRule = ({ title, body }, { brief }) => {
  const problems: string[] = [];
  const words = countWords(body);
  if (words < brief.words.min || words > brief.words.max) {
    problems.push(`the body has ${words} words; it needs ${brief.words.min} to ${brief.words.max}`);
  }
  if (title.trim() === "") {
    problems.push(`the ${brief.titleLabel.toLowerCase()} is empty`);
  } else if (title.length > brief.titleLimit) {
    problems.push(
      `the ${brief.titleLabel.toLowerCase()} has ${title.length} characters; the limit is ${brief.titleLimit}`,
    );
  }
  return problems;
};

// A price, a percentage or a count the source never gave is the most damaging
// thing a draft can invent. Figures written as words are not checked.
const figuresFromSource: DraftRule = (draft, { source }) =>
  figuresNotIn(both(draft), `${source.title}\n${source.body}`).map(
    (figure) => `"${figure}" is not in the source; use only figures the source gives`,
  );

const linksFromSource: DraftRule = (draft, { source }) => {
  const allowed = source.url === undefined ? undefined : withoutTrailingSlash(source.url);
  const allowedAddress = allowed === undefined ? undefined : comparableAddress(allowed);
  return linksIn(both(draft))
    .filter((link) => comparableAddress(link) !== allowedAddress)
    .map((link) =>
      allowed === undefined
        ? `it links to ${link}, but the source has no address; leave links out`
        : `it links to ${link}; the only address allowed is ${allowed}`,
    );
};

const noPlaceholders: DraftRule = (draft) =>
  placeholdersIn(both(draft)).map(
    (placeholder) => `it has the placeholder ${placeholder}; write the real words`,
  );

const plainPunctuation: DraftRule = (draft) => punctuationProblems(both(draft));

const noHype: DraftRule = (draft) =>
  hypeIn(both(draft)).map((phrase) => `it says "${phrase}", which is hype`);

const hashtagsAllowed: DraftRule = ({ body }, { brief }) => {
  const count = (body.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;
  if (count === 0 || count <= brief.hashtagLimit) {
    return [];
  }
  return brief.hashtagLimit === 0
    ? ["it has hashtags; leave them out"]
    : [`it has ${count} hashtags; the limit is ${brief.hashtagLimit}`];
};

export const draftRules: readonly DraftRule[] = [
  lengthInRange,
  figuresFromSource,
  linksFromSource,
  noPlaceholders,
  plainPunctuation,
  noHype,
  hashtagsAllowed,
];

export function checkDraft(
  draft: DraftText,
  context: DraftCheckContext,
  rules: readonly DraftRule[] = draftRules,
): string[] {
  return rules.flatMap((rule) => rule(draft, context));
}

function both({ title, body }: DraftText): string {
  return `${title}\n${body}`;
}
