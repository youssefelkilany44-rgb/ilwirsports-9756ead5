// Single source of truth for XP -> level math.
// Keep this in sync across profile, rewards, and athlete-stats surfaces.
//
// Curve (piecewise, replaces unbounded ×1.25):
//   - L1 → L10:  cost(level) = round-compounded 200 × 1.25 (matches historical totals)
//   - L10 → L20: flat 1,400 XP per level
//   - L20+:      flat 2,200 XP per level
//
// Stored XP is never modified; levels only rise for users above L10. This is
// intentional — the bump triggers a one-time "Season Recalibration" celebration
// on the client (gated by profiles_private.recalibration_seen).

function costForLevel(level: number): number {
  if (level < 1) return 200;
  if (level < 10) {
    // Sequential rounding preserves the exact historical totals for L1..L10.
    let n = 200;
    for (let i = 1; i < level; i++) n = Math.round(n * 1.25);
    return n;
  }
  if (level < 20) return 1400;
  return 2200;
}

export function levelFromXp(xp: number) {
  const safe = Math.max(0, xp | 0);
  let level = 1;
  let acc = 0;
  let need = costForLevel(1);
  while (acc + need <= safe) {
    acc += need;
    level += 1;
    need = costForLevel(level);
  }
  return { level, xpIntoLevel: safe - acc, xpForNext: need };
}

/** Total XP required to enter `targetLevel`; level 1 starts at zero XP. */
export function xpRequiredForLevel(targetLevel: number): number {
  const target = Math.max(1, Math.floor(targetLevel));
  let total = 0;
  for (let level = 1; level < target; level += 1) total += costForLevel(level);
  return total;
}

// Exported for tests/tools only — product code must use levelFromXp().
export const __xpInternals = { costForLevel };
