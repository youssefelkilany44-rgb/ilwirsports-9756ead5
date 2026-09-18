import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { levelFromXp } from "@/lib/xp-utils";
import { REWARDS_CATALOG } from "@/lib/rewards-catalog";

const progressionConsumers = [
  "../lib/rewards-intelligence.functions.ts",
  "../routes/rewards.tsx",
  // NOTE 2026-09-17: locked-motivation.functions.ts removed as dead code
  // (wave-4 purge). Intentionally absent.
  "../lib/personal-motivation.functions.ts",
];
const catalogConsumers = [
  ...progressionConsumers,
  "../lib/profile.functions.ts",
  "../lib/orders.functions.ts",
];

function source(relativePath: string) {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");
}

describe("XP progression has one canonical implementation", () => {
  it("places the Champion and Legend catalog rewards at the canonical XP boundaries", () => {
    const champion = REWARDS_CATALOG.find((reward) => reward.code === "CHAMP20");
    const legend = REWARDS_CATALOG.find((reward) => reward.code === "LGND25");

    expect(champion?.level).toBe(20);
    expect(legend?.level).toBe(30);
    expect(levelFromXp(19_167).level).toBe(20);
    expect(levelFromXp(41_167).level).toBe(30);
  });

  it("does not permit a consumer to carry its own XP curve", () => {
    for (const file of progressionConsumers) {
      expect(source(file), file).not.toMatch(/(?:function\s+levelFromXp|function\s+(?:totalXpForLevel|estimateXpToLevel)|need\s*=\s*Math\.round\(need\s*\*\s*1\.25\))/);
    }
  });

  it("does not permit a consumer to carry a second rewards catalog", () => {
    for (const file of catalogConsumers) {
      expect(source(file), file).not.toMatch(/const\s+REWARDS\s*=\s*\[/);
    }
  });
});
