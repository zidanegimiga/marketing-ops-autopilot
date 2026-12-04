// Checks on drafted text that every kind of draft shares: lengths, figures,
// links, placeholders, punctuation and hype.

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

export function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => word !== "").length;
}

// "2,400", "12.5" and "30" as written; a figure's trailing full stop is not
// part of it. Figures inside an address are left to the link checks.
export function figuresIn(text: string): string[] {
  return unique(withoutLinks(text).match(/\d(?:[\d,.]*\d)?/g) ?? []);
}

// The figures in a draft that the known text never gives, compared without
// thousands separators.
export function figuresNotIn(draft: string, known: string): string[] {
  const allowed = new Set(figuresIn(known).map(normalizeFigure));
  return figuresIn(draft).filter((figure) => !allowed.has(normalizeFigure(figure)));
}

// Addresses with a scheme, starting with www, or written bare with a path,
// such as halden.example/blog/gutters. A bare name with no path is not
// counted, so a missing space after a full stop is not taken for a link.
export function linksIn(text: string): string[] {
  return unique(
    (
      text.match(
        /\bhttps?:\/\/[^\s<>"'()[\]]+|\bwww\.[^\s<>"'()[\]]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s<>"'()[\]]*/gi,
      ) ?? []
    ).map((link) => link.replace(/[.,;:]+$/, "")),
  );
}

// The same address however it is written: with or without the scheme, www
// and a trailing slash, and in any case for the host.
export function comparableAddress(link: string): string {
  const bare = withoutTrailingSlash(link.replace(/^https?:\/\//i, "").replace(/^www\./i, ""));
  const slash = bare.indexOf("/");
  return slash === -1
    ? bare.toLowerCase()
    : `${bare.slice(0, slash).toLowerCase()}${bare.slice(slash)}`;
}

export function withoutTrailingSlash(link: string): string {
  return link.replace(/\/+$/, "");
}

// Such as [name], {{link}} or <customer name>. An address in square brackets
// is a real link written the way some models write links, not a placeholder.
export function placeholdersIn(text: string): string[] {
  return unique(text.match(/\[[^\]\n]*\]|\{\{[^}\n]*\}\}|<[A-Za-z][A-Za-z ]*>/g) ?? []).filter(
    (placeholder) => !isBracketedLink(placeholder),
  );
}

export function punctuationProblems(text: string): string[] {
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
}

export function hypeIn(text: string): string[] {
  const lower = text.toLowerCase().replaceAll("’", "'");
  return hypePhrases.filter((phrase) => containsPhrase(lower, phrase));
}

// Whether the phrase appears as whole words, ignoring case.
export function containsPhrase(text: string, phrase: string): boolean {
  return new RegExp(`(^|[^a-z])${escapeRegExp(phrase.toLowerCase())}($|[^a-z])`).test(
    text.toLowerCase(),
  );
}

function withoutLinks(text: string): string {
  return linksIn(text).reduce((remaining, link) => remaining.replaceAll(link, " "), text);
}

function normalizeFigure(figure: string): string {
  return figure.replaceAll(",", "");
}

function isBracketedLink(text: string): boolean {
  const inside = text.slice(1, -1).trim();
  return inside !== "" && linksIn(inside)[0] === inside.replace(/[.,;:]+$/, "");
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
