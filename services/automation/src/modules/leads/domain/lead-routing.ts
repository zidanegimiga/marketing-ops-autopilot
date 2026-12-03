import type { Lead } from "./lead.ts";

export interface SalesRep {
  readonly id: string;
  readonly name: string;
  // Territories this rep covers for residential work.
  readonly zones: readonly string[];
  readonly commercial: boolean;
}

export interface SalesTeam {
  readonly reps: readonly SalesRep[];
  // Takes anything no territory rule covers.
  readonly leadRepId: string;
}

export interface Assignment {
  readonly strategy: string;
  readonly repId: string;
  readonly repName: string;
  readonly reason: string;
}

export interface RoutingStrategy {
  readonly name: string;
  route(lead: Lead, team: SalesTeam): Assignment;
}

export class SalesTeamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SalesTeamError";
  }
}

// Commercial work goes to the commercial rep, residential work by territory,
// and everything else to the sales lead.
export const territoryRouting: RoutingStrategy = {
  name: "territory",
  route(lead, team) {
    if (lead.propertyType === "commercial") {
      const rep = team.reps.find((candidate) => candidate.commercial);
      if (rep) return assign("territory", rep, "commercial property");
    }
    if (lead.area?.status === "in-area") {
      const { zone } = lead.area;
      const rep = team.reps.find((candidate) => candidate.zones.includes(zone));
      if (rep) return assign("territory", rep, `${zone} territory`);
    }
    return assign("territory", leadRep(team), "no territory matched, sent to the sales lead");
  },
};

export const singleRepRouting: RoutingStrategy = {
  name: "single-rep",
  route(_lead, team) {
    return assign("single-rep", leadRep(team), "every lead goes to the sales lead");
  },
};

function leadRep(team: SalesTeam): SalesRep {
  const rep = team.reps.find((candidate) => candidate.id === team.leadRepId);
  if (rep === undefined) {
    throw new SalesTeamError(`The sales lead ${team.leadRepId} is not in the team`);
  }
  return rep;
}

function assign(strategy: string, rep: SalesRep, reason: string): Assignment {
  return { strategy, repId: rep.id, repName: rep.name, reason };
}
