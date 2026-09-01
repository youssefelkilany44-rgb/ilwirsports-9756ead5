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
    "src/lib/store-rewards.functions.ts",
    "src/lib/mcp/tools/get-my-progress.ts",
  ];

  it("asserts all target files import or use excludeNonXpReasons", () => {
    for (const file of targetFiles) {
      const content = readFileSync(resolve(root, file), "utf-8");
      expect(content).toContain("excludeNonXpReasons");
    }
  });
});
