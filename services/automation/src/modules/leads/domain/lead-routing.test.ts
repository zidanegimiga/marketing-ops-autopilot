import { describe, expect, it } from "vitest";
import { buildLead } from "../testing/build-lead.ts";
import {
  type SalesTeam,
  SalesTeamError,
  singleRepRouting,
  territoryRouting,
} from "./lead-routing.ts";

const team: SalesTeam = {
  reps: [
    { id: "west-rep", name: "West Rep", zones: ["west"], commercial: false },
    { id: "south-rep", name: "South Rep", zones: ["south"], commercial: false },
    { id: "sales-lead", name: "Sales Lead", zones: [], commercial: true },
  ],
  leadRepId: "sales-lead",
};

const inZone = (zone: string) =>
  ({ status: "in-area", name: "Somewhere", zone, matchedBy: "name" }) as const;

describe("territoryRouting", () => {
  it("sends residential work to the rep for the zone", () => {
    expect(territoryRouting.route(buildLead({ area: inZone("south") }), team)).toEqual({
      strategy: "territory",
      repId: "south-rep",
      repName: "South Rep",
      reason: "south territory",
    });
  });

  it("sends commercial work to the commercial rep, whatever the zone", () => {
    const lead = buildLead({ propertyType: "commercial", area: inZone("west") });

    expect(territoryRouting.route(lead, team)).toMatchObject({
      repId: "sales-lead",
      reason: "commercial property",
    });
  });

  it.each([
    ["no area", null],
    ["an unknown area", { status: "unknown", text: "near the mall" } as const],
    ["an area outside", { status: "outside", name: "Thika" } as const],
    ["a zone nobody covers", inZone("north")],
  ])("sends a lead with %s to the sales lead", (_case, area) => {
    expect(territoryRouting.route(buildLead({ area }), team).repId).toBe("sales-lead");
  });
});

describe("singleRepRouting", () => {
  it("sends every lead to the sales lead", () => {
    expect(singleRepRouting.route(buildLead({ area: inZone("west") }), team)).toMatchObject({
      strategy: "single-rep",
      repId: "sales-lead",
    });
  });

  it("fails clearly when the sales lead is not in the team", () => {
    expect(() => singleRepRouting.route(buildLead(), { ...team, leadRepId: "nobody" })).toThrow(
      SalesTeamError,
    );
  });
});
