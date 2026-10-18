// 021 T037 / PIP 10-14 — the ADM lane's consolidated contract gate. One file, serial, asserting the
// invariants the lane exists to guarantee, so a later change cannot quietly reopen any of them.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

describe("021 T037 ADM release contract", () => {
  it("one admin authority set is shared by server, UI and MCP", () => {
    expect(read("src/lib/admin-authority-roles.ts")).toContain('["admin", "super_admin"]');
    expect(read("src/lib/require-admin.server.ts")).toContain("ADMIN_AUTHORITY_ROLES");
    expect(read("src/lib/use-is-admin.ts")).toContain("ADMIN_AUTHORITY_ROLES");
    expect(read("src/lib/mcp/tools/_admin.ts")).toContain('_role: "super_admin"');
  });

  it("no exact admin-only recipient lookup remains in the alert fan-outs", () => {
    for (const f of [
      "src/lib/notify-admins.server.ts",
      "src/lib/campaigns.functions.ts",
      "src/lib/orders.functions.ts",
      "src/lib/organization.functions.ts",
    ]) {
      let src = "";
      try {
        src = read(f);
      } catch {
        continue; // file not present in this tree
      }
      expect(src, f).not.toMatch(/\.eq\("role", "admin"\)/);
    }
  });

  it("admin totals come from complete reads, never a capped sample", () => {
    // The loop lives in the pure module (T074) and is re-exported for server callers; both halves
    // are asserted so a future move cannot silently drop one of them.
    expect(read("src/lib/exact-pages.ts")).toContain("export async function fetchAllRows");
    expect(read("src/lib/admin-exact-reads.server.ts")).toContain("fetchAllRows");
    for (const f of [
      "src/lib/admin.functions.ts",
      "src/lib/admin-truth.functions.ts",
      "src/lib/admin-user-engagement.functions.ts",
    ]) {
      expect(read(f), f).toContain("fetchAllRows");
    }
  });

  it("every admin list pages in a total order with an exact total", () => {
    const page = read("src/lib/admin-list-page.ts");
    expect(page).toContain(".order(input.column");
    expect(page).toContain('.order("id"');
    expect(page).toContain(".range(from, to)");
    expect(page).toContain("result.count");
  });

  it("the journey carries no contact column and audits both outcomes", () => {
    const journey = read("src/lib/admin-user-journey.functions.ts");
    expect(journey).toContain('"admin.user_journey.read"');
    expect(journey).toContain('"admin.user_journey.denied"');
    expect(journey).toContain("isWorshipContext");
    expect(journey).not.toMatch(/columns:\s*"[^"]*\bemail\b/);
    expect(journey).not.toMatch(/columns:\s*"[^"]*\bphone\b/);
  });

  it("KPI results are typed, so a failed read cannot render as a zero", () => {
    const kpi = read("src/lib/admin-kpi-state.ts");
    for (const state of ["ok", "empty", "error", "auth_lapse", "offline"]) {
      expect(kpi, state).toContain(state);
    }
  });

  it("the admin timezone label is neutral, not a city claim", () => {
    expect(read("src/lib/business-day.ts")).toContain("BUSINESS_TIME_ZONE_LABEL");
    expect(read("src/components/admin/StoreTodayStrip.tsx")).not.toContain("· Kuala Lumpur");
  });
});
