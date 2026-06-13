// Client-side mirror of the REWARDS catalogue (server-side authoritative copy
// lives in src/lib/profile.functions.ts). Used for read-only UI surfaces
// like the Level-Up Takeover "Next unlock" footer — never for earning,
// validation, or unlocking logic.
export type RewardDef = {
  level: number;
  code: string;
  percent: number;
  label: string;
};

export const REWARDS_CATALOG: readonly RewardDef[] = [
  { level: 3,  code: "ILWIR5",  percent: 5,  label: "Rising Discount" },
  { level: 6,  code: "ILWIR10", percent: 10, label: "ILWIR+ Welcome" },
  { level: 12, code: "VANG15",  percent: 15, label: "Vanguard Drop" },
  { level: 20, code: "CHAMP20", percent: 20, label: "Champion Tier" },
  { level: 30, code: "LGND25",  percent: 25, label: "Legend Status" },
] as const;

export function nextRewardAfter(level: number): RewardDef | null {
  return REWARDS_CATALOG.find((r) => r.level > level) ?? null;
}
