export interface ServiceArea {
  readonly name: string;
  readonly zone: string;
  readonly aliases?: readonly string[];
}

export interface ServiceAreaDirectory {
  readonly areas: readonly ServiceArea[];
  // Places people ask about that the business does not cover.
  readonly outside: readonly string[];
}

export type AreaMatch = "name" | "alias" | "within-address";

export type AreaResolution =
  | {
      readonly status: "in-area";
      readonly name: string;
      readonly zone: string;
      readonly matchedBy: AreaMatch;
    }
  | { readonly status: "outside"; readonly name: string }
  | { readonly status: "unknown"; readonly text: string };

// One way of recognising an area. Returns undefined to let the next rule try.
type AreaRule = (text: string, directory: ServiceAreaDirectory) => AreaResolution | undefined;

const byName: AreaRule = (text, { areas }) => {
  const area = areas.find((candidate) => simplify(candidate.name) === text);
  return area && inArea(area, "name");
};

const byAlias: AreaRule = (text, { areas }) => {
  const area = areas.find((candidate) =>
    (candidate.aliases ?? []).some((alias) => simplify(alias) === text),
  );
  return area && inArea(area, "alias");
};

// "Kilimani, off Argwings Kodhek Road" names Kilimani. The longest name wins,
// so "South B" is not mistaken for a shorter name it contains.
const withinAddress: AreaRule = (text, { areas }) => {
  const area = longestFirst(areas, (candidate) => candidate.name).find((candidate) =>
    containsWords(text, simplify(candidate.name)),
  );
  return area && inArea(area, "within-address");
};

const outsideServiceArea: AreaRule = (text, { outside }) => {
  const place = outside.find((name) => containsWords(text, simplify(name)));
  return place === undefined ? undefined : { status: "outside", name: place };
};

const areaRules: readonly AreaRule[] = [byName, byAlias, withinAddress, outsideServiceArea];

// Runs the rules in order and returns the first answer.
export function resolveArea(rawText: string, directory: ServiceAreaDirectory): AreaResolution {
  const text = simplify(rawText);
  for (const rule of areaRules) {
    const resolution = rule(text, directory);
    if (resolution !== undefined) {
      return resolution;
    }
  }
  return { status: "unknown", text: rawText.trim() };
}

function inArea(area: ServiceArea, matchedBy: AreaMatch): AreaResolution {
  return { status: "in-area", name: area.name, zone: area.zone, matchedBy };
}

function simplify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsWords(text: string, words: string): boolean {
  return ` ${text} `.includes(` ${words} `);
}

function longestFirst<Item>(items: readonly Item[], key: (item: Item) => string): Item[] {
  return [...items].sort((first, second) => key(second).length - key(first).length);
}
