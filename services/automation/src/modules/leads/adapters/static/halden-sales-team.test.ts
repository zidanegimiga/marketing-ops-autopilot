import { describe, expect, it } from "vitest";
import { haldenSalesTeam } from "./halden-sales-team.ts";
import { haldenServiceAreas } from "./halden-service-areas.ts";

describe("Halden sales team", () => {
  it("covers every territory with exactly one rep", () => {
    const zones = new Set(haldenServiceAreas.areas.map((area) => area.zone));

    for (const zone of zones) {
      const reps = haldenSalesTeam.reps.filter((rep) => rep.zones.includes(zone));
      expect(
        reps.map((rep) => rep.id),
        zone,
      ).toHaveLength(1);
    }
  });

  it("names a sales lead who is in the team", () => {
    expect(haldenSalesTeam.reps.map((rep) => rep.id)).toContain(haldenSalesTeam.leadRepId);
  });
});
