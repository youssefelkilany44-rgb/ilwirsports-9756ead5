import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Dashboard bootstrap contract: Mission Control fetches its four sections
 * through two batched server functions (one 60s pair, one 30s pair), and
 * the four underlying server functions stay exported with their shapes
 * intact for other callers and the 021 contract tests.
 */
describe("admin dashboard bootstrap", () => {
  const route = readFileSync("src/routes/admin.index.tsx", "utf8");
  const bootstrap = readFileSync("src/lib/admin-dashboard.functions.ts", "utf8");

  it("the dashboard reads the two batched queries, not four separate ones", () => {
    expect(route).toContain('"admin-dashboard-kpis"');
    expect(route).toContain('"admin-dashboard-activity"');
    for (const oldKey of [
      '["admin-analytics"]',
      '["admin-hub-health-tiles"]',
      '["admin-hub-recent-user-activity"]',
      '["admin-hub-recent-activity"]',
    ]) {
      expect(route).not.toContain(oldKey);
    }
  });

  it("the bootstrap composes the shared compute functions behind one role check per batch", () => {
    expect(bootstrap).toContain("export const getAdminDashboardKpis");
    expect(bootstrap).toContain("export const getAdminDashboardActivity");
    expect(bootstrap).toContain("computeAdminAnalytics()");
    expect(bootstrap).toContain("computeAdminHealthTiles()");
    expect(bootstrap).toContain("computeRecentUserActivity(");
    expect(bootstrap).toContain("computeRecentAdminActivity(");
  });

  it("the four original server functions stay exported", () => {
    expect(readFileSync("src/lib/admin.functions.ts", "utf8")).toContain(
      "export const getAdminAnalytics",
    );
    expect(readFileSync("src/lib/admin-health-tiles.functions.ts", "utf8")).toContain(
      "export const getAdminHealthTiles",
    );
    expect(readFileSync("src/lib/admin-user-activity.functions.ts", "utf8")).toContain(
      "export const listRecentUserActivity",
    );
    expect(readFileSync("src/lib/admin-audit-list.functions.ts", "utf8")).toContain(
      "export const listRecentAdminActivity",
    );
  });
});
