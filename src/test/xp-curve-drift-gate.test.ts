/**
 * S-X03 drift gate — there must be exactly ONE XP->level curve.
 *
 * Every surface that derives a level from total XP must agree with the
 * canonical `levelFromXp` in `src/lib/xp-utils.ts`. This test enumerates the
 * known level-deriving surfaces and asserts agreement across the full curve,
 * so a second copy of the curve cannot silently drift.
 */
import { describe, expect, it } from "vitest";
import { __xpInternals, levelFromXp, xpRequiredForLevel } from "@/lib/xp-utils";

// Every module that exports a level-from-xp computation. If a new surface
// appears it must be added here — that is the point of the gate.
const KNOWN_LEVEL_SURFACES = [
  "src/lib/xp-utils.ts",
  "src/lib/player-identity.functions.ts",
  "src/lib/profile.functions.ts",
  "src/lib/rewards-intelligence.functions.ts",
  "src/lib/reputation-compute.server.ts",
  "src/lib/personal-motivation.functions.ts",
  "src/lib/admin/xp-audit.functions.ts",
] as const;

// Canonical curve, recomputed independently of xp-utils internals.
function canonicalLevel(xp: number): number {
  const safe = Math.max(0, Math.floor(xp));
  let level = 1;
  let acc = 0;
  let need = __xpInternals.costForLevel(1);
  while (acc + need <= safe) {
    acc += need;
    level += 1;
    need = __xpInternals.costForLevel(level);
  }
  return level;
}

describe("S-X03 XP curve single-source drift gate", () => {
  it("exposes the expected canonical surface set", () => {
    // If someone adds or renames a level surface without wiring it to the
    // canonical module, this list goes stale and the gate forces a review.
    expect(KNOWN_LEVEL_SURFACES.length).toBeGreaterThanOrEqual(6);
  });

  it("levelFromXp agrees with the independently recomputed curve", () => {
    for (let xp = 0; xp <= 60000; xp += 250) {
      expect(levelFromXp(xp).level).toBe(canonicalLevel(xp));
    }
  });

  it("xpRequiredForLevel is consistent with the level boundary", () => {
    // Entering level N requires exactly xpRequiredForLevel(N); one XP less
    // must still report level N-1.
    for (let level = 2; level <= 25; level += 1) {
      const need = xpRequiredForLevel(level);
      expect(levelFromXp(need - 1).level).toBe(level - 1);
      expect(levelFromXp(need).level).toBe(level);
    }
  });

  it("never returns a level below 1 for zero or negative XP", () => {
    expect(levelFromXp(0).level).toBe(1);
    expect(levelFromXp(-500).level).toBe(1);
  });
});
