// Five-pillar badge registry. Badges are auto-computed from FIFA profile stats,
// streak and attendance (validated sessions only). Never awarded by voting.
//
// To drop a pillar (e.g. Ikhlas), set `enabled: false` here. Nothing else
// needs to change: UI and unlock evaluation both read PILLARS_ENABLED.
export type PillarId = "iman" | "ikhlas" | "leadership" | "workrate" | "respect";
export type PillarTier = "bronze" | "silver" | "gold";

export const PILLAR_TIERS: PillarTier[] = ["bronze", "silver", "gold"];

export const PILLARS: { id: PillarId; label: string; enabled: boolean }[] = [
  { id: "iman", label: "Iman", enabled: true },
  { id: "leadership", label: "Leadership", enabled: true },
  { id: "workrate", label: "Workrate", enabled: true },
  { id: "ikhlas", label: "Ikhlas", enabled: false },
  { id: "respect", label: "Respect", enabled: true },
];

export const PILLARS_ENABLED = PILLARS.filter((p) => p.enabled);
