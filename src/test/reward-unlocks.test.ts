import { describe, expect, it } from "vitest";
import { REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { levelFromXp } from "@/lib/xp-utils";
import { grantEligibleRewards } from "@/lib/reward-unlocks";

function legacyLevelFromXp(xp: number) {
  let level = 1;
  let need = 200;
  let accrued = 0;
  while (accrued + need <= xp) {
    accrued += need;
    level += 1;
    need = Math.round(need * 1.25);
  }
  return level;
}

function unlockedCodes(level: number) {
  return REWARDS_CATALOG.filter((reward) => reward.level <= level).map((reward) => reward.code);
}

describe("recalibrated reward grants", () => {
  it("keeps every legacy unlock across 0..60,000 XP in 500 steps", () => {
    for (let xp = 0; xp <= 60_000; xp += 500) {
      const canonical = new Set(unlockedCodes(levelFromXp(xp).level));
      for (const code of unlockedCodes(legacyLevelFromXp(xp))) {
        expect(canonical, `${xp} XP must retain ${code}`).toContain(code);
      }
    }
  });

  it("inserts each eligible tier once and sends one summary for a five-tier crossing", async () => {
    const existing = new Set<string>();
    const notifications: Array<{ title: string; body: string }> = [];
    const database = {
      from: () => ({
        upsert: (rows: Array<{ reward_code: string }>) => ({
          select: async () => {
            const inserted = rows.filter((row) => !existing.has(row.reward_code));
            inserted.forEach((row) => existing.add(row.reward_code));
            return {
              data: inserted.map((row) => ({
                reward_code: row.reward_code,
                level: REWARDS_CATALOG.find((reward) => reward.code === row.reward_code)!.level,
                percent: REWARDS_CATALOG.find((reward) => reward.code === row.reward_code)!.percent,
                label: REWARDS_CATALOG.find((reward) => reward.code === row.reward_code)!.label,
              })),
              error: null,
            };
          },
        }),
      }),
    };

    const notify = async (notice: { title: string; body: string }) => {
      notifications.push(notice);
    };

    await grantEligibleRewards(database, "player-1", 30, notify);
    await grantEligibleRewards(database, "player-1", 30, notify);

    expect(existing).toEqual(new Set(REWARDS_CATALOG.map((reward) => reward.code)));
    expect(notifications).toHaveLength(1);
    expect(notifications[0].body).toContain("5 rewards");
  });
});
