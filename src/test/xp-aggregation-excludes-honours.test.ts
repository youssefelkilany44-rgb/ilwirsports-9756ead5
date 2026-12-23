import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("xp-aggregation-excludes-honours static audit", () => {
  const root = resolve(__dirname, "../..");

  const targetFiles = [
    "src/lib/profile.functions.ts",
    "src/lib/leaderboards.functions.ts",
    "src/lib/reputation-compute.server.ts",
    "src/lib/admin-users.functions.ts",
    // NOTE 2026-09-17: store-rewards.functions.ts and
    // locked-motivation.functions.ts were removed as dead code (no live
    // importer; wave-4 dead-code purge). They are intentionally absent here.
    "src/lib/mcp/tools/get-my-progress.ts",
    "src/lib/rewards-intelligence.functions.ts",
    "src/lib/personal-motivation.functions.ts",
  ];

  it("asserts all target files exclude non-XP reasons", () => {
    for (const file of targetFiles) {
      const content = readFileSync(resolve(root, file), "utf-8");
      if (file === "src/lib/profile.functions.ts") {
        // Profile XP/honours totals are aggregated in Postgres by RPCs that
        // apply the exclusion server-side (get_my_total_xp / get_my_honours_total).
        expect(content).toContain("readMyTotalXp");
        expect(content).not.toContain(".limit(50000)");
      } else {
        expect(content).toContain("excludeNonXpReasons");
      }
    }
  });

  it("wraps every newly-audited XP aggregate before it reaches a terminal query method", () => {
    for (const file of targetFiles.slice(-3)) {
      const content = readFileSync(resolve(root, file), "utf-8");
      const xpReads = content.match(/\.from\("xp_events"\)/g) ?? [];
      const filteredReads =
        content.match(/excludeNonXpReasons\([\s\S]{0,280}?\.from\("xp_events"\)/g) ?? [];
      expect(filteredReads.length, file).toBe(xpReads.length);
    }
  });
});
