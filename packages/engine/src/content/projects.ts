/**
 * Space race projects (science victory). They follow the usual 4X structure:
 * a satellite, a crewed moon landing, three colony ship parts, then the launch.
 * The ship then travels for balance.victory.science.travelTurns before it arrives.
 * Costs live in balance.victory.science.projectCosts.
 */
export interface ProjectDef {
  id: string;
  name: string;
  tech?: string;
  /** Projects this civ must finish first. */
  requires: string[];
  tooltip: string;
}

export const PROJECTS: ProjectDef[] = [
  { id: "orbital-satellite", name: "Orbital Satellite", tech: "rocketry", requires: [], tooltip: "Space race step 1: reveals the whole map." },
  { id: "moon-landing", name: "Crewed Moon Landing", tech: "satellites", requires: ["orbital-satellite"], tooltip: "Space race step 2." },
  { id: "colony-habitat", name: "Colony Ship: Habitat", tech: "robotics", requires: ["moon-landing"], tooltip: "Colony ship part (one of three)." },
  { id: "colony-reactor", name: "Colony Ship: Reactor", tech: "fusion", requires: ["moon-landing"], tooltip: "Colony ship part (one of three)." },
  { id: "colony-drive", name: "Colony Ship: Drive", tech: "nanomaterials", requires: ["moon-landing"], tooltip: "Colony ship part (one of three)." },
  {
    id: "colony-launch",
    name: "Launch the Colony Ship",
    requires: ["colony-habitat", "colony-reactor", "colony-drive"],
    tooltip: "Final step: the ship sets off, and the science victory comes when it arrives.",
  },
];

export const PROJECT_BY_ID: Record<string, ProjectDef> = Object.fromEntries(PROJECTS.map((p) => [p.id, p]));

/** The city-center project that turns all of a city's production into civilian goods. It never finishes. */
export const GOODS_PROJECT = "civilian-goods";
export const GOODS_PROJECT_INFO = {
  name: "Civilian Goods",
  tooltip: "City-center project: all production becomes civilian goods, which keep your citizens happy and build your market presence abroad. Runs until something else is queued in front of it.",
};

export function isGoodsProject(item: { kind: string; id: string } | undefined): boolean {
  return !!item && item.kind === "project" && item.id === GOODS_PROJECT;
}
