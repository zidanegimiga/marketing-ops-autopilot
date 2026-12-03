import { describe, expect, it } from "vitest";
import { buildLead } from "../testing/build-lead.ts";
import { gradeFor, urgentFirstScoring, weightedScoring } from "./lead-scoring.ts";

const kilimani = { status: "in-area", name: "Kilimani", zone: "west", matchedBy: "name" } as const;

describe("gradeFor", () => {
  it.each([
    [60, "hot"],
    [59, "warm"],
    [35, "warm"],
    [34, "cold"],
    [-10, "cold"],
  ] as const)("grades %i points as %s", (points, grade) => {
    expect(gradeFor(points)).toBe(grade);
  });
});

describe("weightedScoring", () => {
  it("adds points for the service, contact details and territory, with reasons", () => {
    expect(weightedScoring.score(buildLead({ area: kilimani }))).toEqual({
      strategy: "weighted",
      points: 55,
      grade: "warm",
      reasons: [
        "service roof repair +20",
        "phone number given +15",
        "email given +5",
        "in the west territory +15",
      ],
    });
  });

  it("grades an urgent storm job in the territory hot", () => {
    const lead = buildLead({ service: "storm_damage", urgent: true, email: null, area: kilimani });

    expect(weightedScoring.score(lead)).toMatchObject({ points: 85, grade: "hot" });
  });

  it("takes points off a job outside the service area", () => {
    const lead = buildLead({
      service: "roof_replacement",
      propertyType: "commercial",
      phone: null,
      area: { status: "outside", name: "Thika" },
    });

    expect(weightedScoring.score(lead)).toMatchObject({ points: 5, grade: "cold" });
    expect(weightedScoring.score(lead).reasons).toContain("outside the service area (Thika) -40");
  });

  it("leaves out reasons worth nothing", () => {
    const lead = buildLead({ service: "other", email: null, area: null });

    expect(weightedScoring.score(lead).reasons).toEqual(["phone number given +15"]);
  });
});

describe("urgentFirstScoring", () => {
  it("grades an urgent, reachable lead hot whatever its points", () => {
    const lead = buildLead({ service: "gutters", urgent: true, email: null, area: null });

    expect(urgentFirstScoring.score(lead)).toMatchObject({
      strategy: "urgent-first",
      points: 50,
      grade: "hot",
      reasons: expect.arrayContaining(["urgent leads are always hot"]),
    });
  });

  it("does not promote urgent jobs outside the service area", () => {
    const lead = buildLead({ urgent: true, area: { status: "outside", name: "Nakuru" } });

    expect(urgentFirstScoring.score(lead).grade).toBe("cold");
  });

  it("matches the weighted grade for leads that are not urgent", () => {
    const lead = buildLead({ area: kilimani });

    expect(urgentFirstScoring.score(lead)).toMatchObject({ grade: "warm", points: 55 });
  });
});
