import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_OPERATIONS_REGISTRY, buildCoverageReport } from "@/lib/admin-operations-registry";

describe("T006 / FR-001: Admin Operations Registry Inventory Guard", () => {
  const inventoryPath = resolve(process.cwd(), "specs/007-launch-readiness-programme/registry-inventory.md");

  it("registry inventory file exists and is not empty", () => {
    expect(existsSync(inventoryPath)).toBe(true);
    const content = readFileSync(inventoryPath, "utf8");
    expect(content.length).toBeGreaterThan(100);
  });

  it("parses inventory and fails if fewer than 30 entries are found", () => {
    const content = readFileSync(inventoryPath, "utf8");

    // Extract table rows: | number | `id` | `pattern` | ...
    const rowMatches = content.match(/^\|\s*\d+\s*\|\s*`[^`]+`\s*\|/gm) || [];
    
    // Guard: Must find AT LEAST 30 surfaces lacking full guide
    expect(rowMatches.length).toBeGreaterThanOrEqual(30);

    // Cross-check against live registry coverage report
    const report = buildCoverageReport([]);
    const adminEntries = ADMIN_OPERATIONS_REGISTRY.filter((e) => e.scope === "admin");
    const lackingGuide = adminEntries.filter((e) => e.guideStatus !== "full_guide");

    expect(rowMatches.length).toBe(lackingGuide.length);
    expect(report.registryCount).toBeGreaterThanOrEqual(100);
  });

  it("negative control: parser rejects inventory payloads with fewer than 30 entries", () => {
    function validateInventoryFloor(md: string, floor = 30): number {
      const rows = md.match(/^\|\s*\d+\s*\|\s*`[^`]+`\s*\|/gm) || [];
      if (rows.length < floor) {
        throw new Error(`Inventory count ${rows.length} is below safety floor of ${floor}`);
      }
      return rows.length;
    }

    // Mock truncated inventory with only 5 entries
    const fakeTruncated = `
| # | ID | Route Pattern | Title | Category | Classification | Guide Status | Batch |
|---|---|---|---|---|---|---|---|
| 1 | \`funnel\` | \`/admin/funnel\` | Session Join Funnel | Analytics | \`primary_operational\` | \`compact_only\` | \`1\` |
| 2 | \`audit\` | \`/admin/audit\` | Audit | Security | \`redirect\` | \`intentionally_excluded\` | \`1\` |
| 3 | \`mvp\` | \`/admin/mvp\` | MVP Awards | Competitions | \`primary_operational\` | \`not_started\` | \`2\` |
`;

    expect(() => validateInventoryFloor(fakeTruncated, 30)).toThrow("below safety floor of 30");
  });
});
