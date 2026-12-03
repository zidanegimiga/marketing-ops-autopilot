import type { SalesTeam } from "../../domain/lead-routing.ts";

export const haldenSalesTeam: SalesTeam = {
  reps: [
    { id: "njeri-wambugu", name: "Njeri Wambugu", zones: ["west", "north"], commercial: false },
    {
      id: "collins-odhiambo",
      name: "Collins Odhiambo",
      zones: ["east", "south"],
      commercial: false,
    },
    { id: "halima-abdi", name: "Halima Abdi", zones: [], commercial: true },
  ],
  leadRepId: "halima-abdi",
};
