import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { inventory, sourceSites } from "./support/021-source-inventory";

const ROOT = join(__dirname, "..", "..");
const SITES = inventory(ROOT);
// Disposition after 021 T029: admin-store-overview.ts no longer contains any capped read (its totals
// come from the exact staff_store_overview_totals aggregate), so it leaves this list explicitly.
// Disposition after 021 T029: admin-user-engagement.functions.ts no longer contains any capped
// read (every input now goes through fetchAllRows), so it leaves this list explicitly, exactly as
// admin-store-overview.ts did when its totals moved into the aggregate.
const capFiles = [
  "src/lib/admin.functions.ts",
  "src/lib/admin-truth.functions.ts",
  "src/lib/admin-player-command.functions.ts",
  "src/lib/admin-audit-list.functions.ts",
  "src/lib/admin-articles.functions.ts",
];

describe("021 T005 admin data contract inventory", () => {
  it("detects fixed and computed caps without confusing exact counts with completeness", () => {
    const sites = sourceSites("fixture.ts", `
      db.from("orders").select("id", {count: "exact"}).limit(1000);
      query.limit(input.limit ?? 200);
      // query.limit(5000);
      const text = "query.limit(5000)";
    `);
    expect(sites.filter((site) => site.kind === "limit").map((site) => site.expression)).toEqual([
      'db.from("orders").select("id", {count: "exact"}).limit(1000)',
      'query.limit(input.limit ?? 200)',
    ]);
  });

  it("records every cap in each named aggregate/list source, not just a total count", () => {
    const sites = SITES.filter((site) => site.kind === "limit");
    for (const file of capFiles) {
      const matches = sites.filter((site) => site.file === file);
      expect(matches.length, file).toBeGreaterThan(0);
      expect(matches.every((site) => site.line > 0 && site.expression.includes(".limit(")), file).toBe(true);
    }
  });

  it("records the disposition of each named exposure after 021 T029", () => {
    const sites = SITES.filter((site) => site.kind === "limit");
    // Repaired: the accounts 5000-profile read and the 10000-event read are gone (exact RPC).
    expect(
      sites.some((site) => site.file === "src/lib/admin-truth.functions.ts" && site.expression.endsWith(".limit(5000)")),
    ).toBe(false);
    expect(
      sites.some((site) => site.file === "src/lib/admin-truth.functions.ts" && site.expression.endsWith(".limit(10000)")),
    ).toBe(false);
    // Repaired: the store overview has no capped read left.
    expect(sites.some((site) => site.file === "src/lib/mcp/tools/admin-store-overview.ts")).toBe(false);
    // Repaired by T029: the engagement inputs are complete reads, so no cap remains to record.
    expect(
      sites.some((site) => site.file === "src/lib/admin-user-engagement.functions.ts" && site.expression.endsWith(".limit(2000)")),
    ).toBe(false);
  });

  it("the store overview reads exact staff totals and fails closed on a failed aggregate", () => {
    const text = readFileSync(join(ROOT, "src/lib/mcp/tools/admin-store-overview.ts"), "utf8");
    expect(text).toContain("staff_store_overview_totals");
    expect(text).toContain("overviewReadFailed");
    expect(text).not.toContain("truncated order result");
    expect(text).not.toContain("orders.reduce");
  });
});
