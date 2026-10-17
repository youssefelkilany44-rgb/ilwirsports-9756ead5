import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { inventory, sourceSites } from "./support/021-source-inventory";

const ROOT = join(__dirname, "..", "..");
const SITES = inventory(ROOT);
const capFiles = [
  "src/lib/admin.functions.ts",
  "src/lib/admin-truth.functions.ts",
  "src/lib/admin-user-engagement.functions.ts",
  "src/lib/admin-player-command.functions.ts",
  "src/lib/mcp/tools/admin-store-overview.ts",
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

  it("pins the observed 5000-profile, 2000-engagement and 1000-order exposures", () => {
    const sites = SITES.filter((site) => site.kind === "limit");
    for (const [file, cap] of [
      ["src/lib/admin-truth.functions.ts", "5000"],
      ["src/lib/admin-user-engagement.functions.ts", "2000"],
      ["src/lib/mcp/tools/admin-store-overview.ts", "1000"],
    ]) {
      expect(sites.some((site) => site.file === file && site.expression.endsWith(`.limit(${cap})`)), file).toBe(true);
    }
  });

  it("keeps the existing incomplete-overview failure explicit rather than calling it exact revenue", () => {
    const text = readFileSync(join(ROOT, "src/lib/mcp/tools/admin-store-overview.ts"), "utf8");
    expect(text).toContain("ord.count > orders.length");
    expect(text).toContain("truncated order result");
    expect(text).toContain("orders.reduce");
  });
});
