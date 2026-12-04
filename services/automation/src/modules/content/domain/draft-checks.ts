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

const hypePhrases = [
  "game changer",
  "game-changer",
  "best in nairobi",
  "best in kenya",
  "unbeatable",
  "revolutionary",
  "world-class",
  "world class",
  "second to none",
  "cutting-edge",
  "cutting edge",
  "look no further",
  "don't miss out",
  "act now",
];

// En and em dashes, built from their code points so the source stays plain.
const longDash = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`);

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
const figuresFromSource: DraftRule = (draft, { source }) => {
  const known = new Set(figures(`${source.title}\n${source.body}`).map(normalizeFigure));
  return unique(figures(withoutLinks(both(draft))))
    .filter((figure) => !known.has(normalizeFigure(figure)))
    .map((figure) => `"${figure}" is not in the source; use only figures the source gives`);
};

const linksFromSource: DraftRule = (draft, { source }) => {
  const allowed = source.url === undefined ? undefined : withoutTrailingSlash(source.url);
  const allowedAddress = allowed === undefined ? undefined : comparableAddress(allowed);
  return unique(links(both(draft)))
    .filter((link) => comparableAddress(link) !== allowedAddress)
    .map((link) =>
      allowed === undefined
        ? `it links to ${link}, but the source has no address; leave links out`
        : `it links to ${link}; the only address allowed is ${allowed}`,
    );
};

// An address in square brackets is a real link written the way some models
// write links, not a placeholder; the link rule checks it.
const noPlaceholders: DraftRule = (draft) =>
  unique(both(draft).match(/\[[^\]\n]*\]|\{\{[^}\n]*\}\}|<[A-Za-z][A-Za-z ]*>/g) ?? [])
    .filter((placeholder) => !isBracketedLink(placeholder))
    .map((placeholder) => `it has the placeholder ${placeholder}; write the real words`);

const plainPunctuation: DraftRule = (draft) => {
  const text = both(draft);
  const problems: string[] = [];
  if (text.includes("!")) {
    problems.push("it uses an exclamation mark");
  }
  if (/\p{Extended_Pictographic}/u.test(text)) {
    problems.push("it uses an emoji");
  }
  if (longDash.test(text)) {
    problems.push("it uses a long dash; use a comma or a full stop instead");
  }
  return problems;
};

const noHype: DraftRule = (draft) => {
  const text = both(draft).toLowerCase().replaceAll("’", "'");
  return hypePhrases
    .filter((phrase) => new RegExp(`(^|[^a-z])${escapeRegExp(phrase)}($|[^a-z])`).test(text))
    .map((phrase) => `it says "${phrase}", which is hype`);
};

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

export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => word !== "").length;
}

function both({ title, body }: DraftText): string {
  return `${title}\n${body}`;
}

// "2,400", "12.5" and "30" as written; a figure's trailing full stop is not
// part of it.
function figures(text: string): string[] {
  return text.match(/\d(?:[\d,.]*\d)?/g) ?? [];
}

function normalizeFigure(figure: string): string {
  return figure.replaceAll(",", "");
}

// Addresses with a scheme, starting with www, or written bare with a path,
// such as halden.example/blog/gutters. A bare name with no path is not
// counted, so a missing space after a full stop is not taken for a link.
function links(text: string): string[] {
  return (
    text.match(
      /\bhttps?:\/\/[^\s<>"'()[\]]+|\bwww\.[^\s<>"'()[\]]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s<>"'()[\]]*/gi,
    ) ?? []
  ).map((link) => link.replace(/[.,;:]+$/, ""));
}

function isBracketedLink(text: string): boolean {
  const inside = text.slice(1, -1).trim();
  return inside !== "" && links(inside)[0] === inside.replace(/[.,;:]+$/, "");
}

// The same address however it is written: with or without the scheme, www
// and a trailing slash, and in any case for the host.
function comparableAddress(link: string): string {
  const bare = withoutTrailingSlash(link.replace(/^https?:\/\//i, "").replace(/^www\./i, ""));
  const slash = bare.indexOf("/");
  return slash === -1
    ? bare.toLowerCase()
    : `${bare.slice(0, slash).toLowerCase()}${bare.slice(slash)}`;
}

// Figures inside an address, such as a date in a post's path, are checked as
// part of the link instead.
function withoutLinks(text: string): string {
  return links(text).reduce((remaining, link) => remaining.replaceAll(link, " "), text);
}

function withoutTrailingSlash(link: string): string {
  return link.replace(/\/+$/, "");
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
