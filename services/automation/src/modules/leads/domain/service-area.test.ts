import { describe, expect, it } from "vitest";
import { resolveArea, type ServiceAreaDirectory } from "./service-area.ts";

const directory: ServiceAreaDirectory = {
  areas: [
    { name: "Kilimani", zone: "west" },
    { name: "South B", zone: "south" },
    { name: "Rongai", zone: "south", aliases: ["Ongata Rongai"] },
    { name: "Industrial Area", zone: "east" },
  ],
  outside: ["Thika", "Nakuru"],
};

describe("resolveArea", () => {
  it("matches a name regardless of case and punctuation", () => {
    expect(resolveArea(" kilimani. ", directory)).toEqual({
      status: "in-area",
      name: "Kilimani",
      zone: "west",
      matchedBy: "name",
    });
  });

  it("matches a known alias", () => {
    expect(resolveArea("Ongata Rongai", directory)).toMatchObject({
      name: "Rongai",
      matchedBy: "alias",
    });
  });

  it("finds a known name inside a longer address", () => {
    expect(resolveArea("Kilimani, off Argwings Kodhek Road", directory)).toMatchObject({
      name: "Kilimani",
      matchedBy: "within-address",
    });
  });

  it("does not match part of a word", () => {
    expect(resolveArea("South Bay", directory)).toEqual({ status: "unknown", text: "South Bay" });
  });

  it("prefers an area name over the outside list", () => {
    expect(resolveArea("Industrial Area, near Thika Road", directory)).toMatchObject({
      status: "in-area",
      name: "Industrial Area",
    });
  });

  it("recognises places outside the service area", () => {
    expect(resolveArea("our church hall in Thika", directory)).toEqual({
      status: "outside",
      name: "Thika",
    });
  });

  it("reports anything else as unknown", () => {
    expect(resolveArea("  near the big mall ", directory)).toEqual({
      status: "unknown",
      text: "near the big mall",
    });
  });
});
