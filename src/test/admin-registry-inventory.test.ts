import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_OPERATIONS_REGISTRY, buildCoverageReport } from "@/lib/admin-operations-registry";

/**
 * T006 / FR-001 — inventory guard.
 *
 * The original guard asserted "at least 30 surfaces lack a full guide". That
 * floor encoded the state of the programme *before* T020, so completing T020
 * would fail the guard even though the inventory was correct. A guard must
 * fail when the artifact is wrong, not when the work is finished.
 *
 * The guard now asserts completeness instead of volume: every admin entry whose
 * guideStatus is not full_guide must appear in the inventory, exactly once, and
 * the summary table must agree with the live coverage report. That is strictly
 * stronger than a count floor — a truncated or stale inventory fails either way.
 */
const inventoryPath = resolve(process.cwd(), "specs/007-launch-readiness-programme/registry-inventory.md");

function parseInventoryIds(md: string): string[] {
  return [...md.matchAll(/^\|\s*\d+\s*\|\s*`([^`]+)`\s*\|/gm)].map((m) => m[1]);
}

describe("T006 / FR-001: Admin Operations Registry Inventory Guard", () => {
  it("registry inventory file exists and is not empty", () => {
    expect(existsSync(inventoryPath)).toBe(true);
    const content = readFileSync(inventoryPath, "utf8");
    expect(content.length).toBeGreaterThan(100);
  });

  it("lists every non-full_guide admin surface exactly once", () => {
    const content = readFileSync(inventoryPath, "utf8");
    const ids = parseInventoryIds(content);

    const report = buildCoverageReport([]);
    const adminEntries = ADMIN_OPERATIONS_REGISTRY.filter((e) => e.scope === "admin");
    const lackingGuide = adminEntries.filter((e) => e.guideStatus !== "full_guide");

    // Completeness: the id sets must match, in both directions.
    expect([...ids].sort()).toEqual(lackingGuide.map((e) => e.id).sort());
    expect(new Set(ids).size).toBe(ids.length);

    // The registry itself must stay large enough that "nothing parsed" cannot pass.
    expect(report.registryCount).toBeGreaterThanOrEqual(100);
  });

  it("summary table agrees with the live coverage report", () => {
    const content = readFileSync(inventoryPath, "utf8");
    const report = buildCoverageReport([]);

    const adminRow = content.match(/^\| \*\*Admin Operations\*\* \|([^\n]+)$/m);
    expect(adminRow, "Admin Operations summary row").toBeTruthy();

    const cells = adminRow![1]
      .split("|")
      .map((c) => c.trim())
      .filter(Boolean);
    // Total | Full Guide | Compact Only | Not Started | Intentionally Excluded
    expect(Number(cells[0])).toBe(report.registryCount);
    expect(Number(cells[1])).toBe(report.guideStatusCounts.full_guide);
    expect(Number(cells[2])).toBe(report.guideStatusCounts.compact_only);
    expect(Number(cells[3])).toBe(report.guideStatusCounts.not_started);
    expect(Number(cells[4])).toBe(report.guideStatusCounts.intentionally_excluded);
  });

  it("negative control: a truncated inventory fails the completeness check", () => {
    const truncated = `
| # | ID | Route Pattern | Title | Category | Classification | Guide Status | Batch |
|---|---|---|---|---|---|---|---|
| 1 | \`funnel\` | \`/admin/funnel\` | Session Join Funnel | Analytics | \`primary_operational\` | \`compact_only\` | \`1\` |
`;
    const ids = parseInventoryIds(truncated);
    const expected = ADMIN_OPERATIONS_REGISTRY.filter(
      (e) => e.scope === "admin" && e.guideStatus !== "full_guide",
    ).map((e) => e.id);

    expect(ids).toEqual(["funnel"]);
    expect(ids.length).toBeLessThan(expected.length);
    expect([...ids].sort()).not.toEqual([...expected].sort());
  });

  it("negative control: a duplicate row fails the exactly-once check", () => {
    const duplicated = `
| 1 | \`funnel\` | \`/admin/funnel\` | Session Join Funnel | Analytics | \`primary_operational\` | \`compact_only\` | \`1\` |
| 2 | \`funnel\` | \`/admin/funnel\` | Session Join Funnel | Analytics | \`primary_operational\` | \`compact_only\` | \`1\` |
`;
    const ids = parseInventoryIds(duplicated);
    expect(ids.length).toBe(2);
    expect(new Set(ids).size).toBe(1);
  });
});
