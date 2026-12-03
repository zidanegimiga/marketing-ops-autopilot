import { describe, expect, it } from "vitest";
import { haldenServiceAreas } from "./halden-service-areas.ts";

describe("Halden service areas", () => {
  it("uses every name and alias once", () => {
    const names = [
      ...haldenServiceAreas.areas.flatMap((area) => [area.name, ...(area.aliases ?? [])]),
      ...haldenServiceAreas.outside,
    ].map((name) => name.toLowerCase());

    expect(new Set(names).size).toBe(names.length);
  });

  it("splits the areas into the four territories", () => {
    const zones = new Set(haldenServiceAreas.areas.map((area) => area.zone));

    expect([...zones].sort()).toEqual(["east", "north", "south", "west"]);
  });
});
