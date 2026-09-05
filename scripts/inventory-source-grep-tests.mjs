#!/usr/bin/env node
/**
 * S-Z25: Inventory every test that reads source text and rank it 1..N.
 * Categorizes and ranks tests by risk:
 * Rank 1 (Critical Risk): Direct UI string assertions that belong in render tests.
 * Rank 2 (Medium Risk): Function call or handler wiring checks that belong in behavior tests.
 * Rank 3 (Low Risk): Architectural guards (e.g. SecDef, RLS table coverage, export audits).
 * Rank 4 (Legitimate): Static schema/migration parser tests.
 */

import fs from "node:fs";
import path from "node:path";

export function inventorySourceGrepTests(testDir = "src/test") {
  const inventory = [];
  const entries = fs.readdirSync(testDir, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isFile() || (!entry.name.endsWith(".test.ts") && !entry.name.endsWith(".test.tsx"))) {
      continue;
    }
    const fullPath = path.join(testDir, entry.name);
    const content = fs.readFileSync(fullPath, "utf8");

    if (content.includes("readFileSync") || content.includes(".includes(") || content.includes(".match(")) {
      const readsSource = content.includes("src/") || content.includes("supabase/migrations") || content.includes(".tsx") || content.includes(".ts");
      if (!readsSource) continue;

      let rank = 3;
      let category = "Architectural Guard";
      let recommendation = "Maintain as structural guard with normalized whitespace";

      // Detect rank 1: tests searching for exact user-visible text in source
      if (
        content.includes("toContain(\"") &&
        (content.includes("button") || content.includes("label") || content.includes("title") || content.includes("header") || content.includes("text-"))
      ) {
        rank = 1;
        category = "Fragile Rendered String Match";
        recommendation = "Migrate to @testing-library/react render test with getByText / getByRole";
      } else if (content.includes("export const ") || content.includes("createServerFn") || content.includes("useServerFn")) {
        rank = 2;
        category = "Wiring / Handler Grep";
        recommendation = "Migrate to integration behavior test asserting invocation outcomes";
      } else if (content.includes(".sql") || content.includes("migrations/")) {
        rank = 4;
        category = "Migration / Schema Verification";
        recommendation = "Keep as schema/migration static invariant check";
      }

      const matchCount = (content.match(/readFileSync/g) || []).length;

      inventory.push({
        file: entry.name,
        rank,
        category,
        recommendation,
        readFileSyncOccurrences: matchCount,
      });
    }
  }

  // Sort by Rank ascending (Rank 1 first)
  inventory.sort((a, b) => a.rank - b.rank || a.file.localeCompare(b.file));

  // Assign 1..N order
  return inventory.map((item, idx) => ({
    order: idx + 1,
    ...item,
  }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const result = inventorySourceGrepTests();
  console.log(`Audited ${result.length} test files reading source text:`);
  console.log(JSON.stringify(result.slice(0, 10), null, 2));
}
