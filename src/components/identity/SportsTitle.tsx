/**
 * SportsTitle — dynamic luxury sports title derived from sport + stats.
 * Pure helper, no fetch. Used in QuickSheet and /u/$handle hero.
 *
 * Examples: "Court Architect", "Night Runner", "Iron Midfielder",
 * "Squad General", "Weekend Warrior", "Brotherhood Builder".
 */
export type TitleInput = {
  sport?: string | null;
  hosted?: number;
  joined?: number;
  attendanceRate?: number | null;
  streak?: number | null;
  level?: number | null;
};

export function pickSportsTitle({
  sport,
  hosted = 0,
  joined = 0,
  attendanceRate = 0,
  streak = 0,
  level = 1,
}: TitleInput): string {
  const s = (sport ?? "").toLowerCase();
  if (hosted >= 8)
    return s.includes("foot") || s.includes("soccer") ? "Squad General" : "Court Architect";
  if (hosted >= 3) return "Brotherhood Builder";
  if ((attendanceRate ?? 0) >= 90 && joined >= 10) return "Iron Midfielder";
  if ((streak ?? 0) >= 7) return "Night Runner";
  if (joined >= 15) return "Weekend Warrior";
  if ((level ?? 1) >= 10) return "Silent Assassin";
  if (joined >= 5) return "Rising Striker";
  return "Rookie Athlete";
}
