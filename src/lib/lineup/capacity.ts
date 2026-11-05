import { defaultLimits, type Formation } from "./formations";

export const MAX_SESSION_CAPACITY = 200;

/** The canonical booking capacity for an enabled lineup. */
export function canonicalLineupCapacity(
  formation: Formation | null | undefined,
  teamCount: number,
  benchPerTeam: number,
): number | null {
  if (
    !formation ||
    !Number.isInteger(teamCount) ||
    teamCount < 2 ||
    teamCount > 4 ||
    !Number.isInteger(benchPerTeam) ||
    benchPerTeam < 0
  ) {
    return null;
  }

  const capacity = (formation.slots.length + benchPerTeam) * teamCount;
  return capacity <= MAX_SESSION_CAPACITY ? capacity : null;
}

/** Maximum per-team bench that keeps the total booking capacity within the product limit. */
export function maxLineupBench(formation: Formation | null | undefined, teamCount: number): number {
  if (!formation || !Number.isInteger(teamCount) || teamCount < 2 || teamCount > 4) return 0;
  return Math.max(0, Math.floor(MAX_SESSION_CAPACITY / teamCount) - formation.slots.length);
}

/** Resolve an omitted bench from the current capacity, then return a canonical capacity. */
export function capacityForLineup(
  formation: Formation | null | undefined,
  teamCount: number,
  currentCapacity: number,
  benchPerTeam?: number,
): { capacity: number; benchPerTeam: number } | null {
  if (!formation) return null;
  const maximum = maxLineupBench(formation, teamCount);
  const derived = defaultLimits(formation, currentCapacity, teamCount)?.subCap ?? 0;
  const bench = benchPerTeam ?? Math.min(maximum, derived);
  if (bench > maximum) return null;
  const capacity = canonicalLineupCapacity(formation, teamCount, bench);
  return capacity === null ? null : { capacity, benchPerTeam: bench };
}
