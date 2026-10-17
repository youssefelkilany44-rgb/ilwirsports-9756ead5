// 021 T026 / FR-012, FR-014 — one admin authority, shared by server and UI.
// A super_admin is an admin; store_manager, tournament_manager and moderator are not.
// Pure predicate tests run first, then the real call sites are read to prove they
// use the shared authority instead of an exact "admin" literal.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hasAdminAuthority } from "@/lib/require-admin.server";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("021 T026 shared admin authority", () => {
  it("a super_admin-only account has admin authority", () => {
    expect(hasAdminAuthority(["super_admin"])).toBe(true);
  });

  it("an admin-only account has admin authority", () => {
    expect(hasAdminAuthority(["admin"])).toBe(true);
  });

  it("store_manager, tournament_manager and moderator do not have admin authority", () => {
    expect(hasAdminAuthority(["store_manager"])).toBe(false);
    expect(hasAdminAuthority(["tournament_manager"])).toBe(false);
    expect(hasAdminAuthority(["moderator"])).toBe(false);
  });

  it("an empty or unknown role set is denied, never treated as admin", () => {
    expect(hasAdminAuthority([])).toBe(false);
    expect(hasAdminAuthority(["user"])).toBe(false);
  });

  it("seo-audit's admin gate uses the shared authority, not an exact 'admin' literal", () => {
    const src = read("src/lib/seo-audit.functions.ts");
    // The exact-match gate that refused a super_admin-only account.
    expect(src).not.toMatch(/some\(\(r: \{ role: string \}\) => r\.role === "admin"\)/);
    expect(src).toMatch(/hasAdminAuthority\(/);
  });

  it("admin-pulse's caller gates still resolve from the shared staff role, not a literal list", () => {
    const src = read("src/lib/admin-pulse.functions.ts");
    expect(src).toContain("const role = await assertStaffRole(supabase, actorId);");
  });

  it("the client admin gate accepts the same admin set as the server (super_admin included)", () => {
    const src = read("src/lib/use-is-admin.ts");
    // The UI must not be stricter than the server. Plain string checks: no multi-line regex.
    expect(src).toContain("useHasAnyStaffRole(ADMIN_AUTHORITY_ROLES)");
    expect(src).not.toContain('useHasAnyStaffRole(["admin"])');
  });
  it("an unresolved role stays unknown (null), never coerced to a non-admin answer", () => {
    const src = read("src/lib/use-is-admin.ts");
    expect(src).toMatch(/useState<boolean \| null>\(null\)/);
  });


  it("every caller-facing admin gate in the T026 lane uses the shared authority, not an exact admin literal", () => {
    const CALLER_GATES = [
      "src/lib/admin/rpc-errors.functions.ts",
      "src/lib/admin/sw-errors.functions.ts",
      "src/lib/admin-entity-backfill.functions.ts",
      "src/lib/admin-mosque-metrics.functions.ts",
      "src/lib/payments-flow.functions.ts",
      "src/lib/permission-denied-breakdown.functions.ts",
      "src/lib/personal-motivation.functions.ts",
      "src/lib/seo-findings.functions.ts",
      "src/lib/admin/login-audit.functions.ts",
      "src/lib/admin-analytics.functions.ts",
      "src/lib/admin-competitions-hub.functions.ts",
      "src/lib/admin-truth.functions.ts",
      "src/lib/admin-user-engagement.functions.ts",
    ];
    for (const file of CALLER_GATES) {
      const src = read(file);
      // Two legitimate forms, both over the ONE shared set: the roles-array predicate, or an
      // RPC loop over ADMIN_AUTHORITY_ROLES (admin-user-engagement checks has_role per role).
      const usesSharedSet = src.includes("hasAdminAuthority(") || src.includes("ADMIN_AUTHORITY_ROLES");
      expect(usesSharedSet, file).toBe(true);
      expect(src, file).not.toMatch(/r\.role === "admin"\)/);
      expect(src, file).not.toMatch(/roles\.includes\("admin"\)/);
    }
  });

  it("the visibility gates decide by the shared authority, so a super_admin is not hidden from reports or payments", () => {
    for (const file of ["src/lib/admin-pulse.functions.ts", "src/lib/admin-player-command.functions.ts"]) {
      const src = read(file);
      expect(src, file).not.toMatch(/role === "admin" \|\|/);
      expect(src, file).toContain("hasAdminAuthority([role])");
    }
  });

  it("the explicit staff lists keep admin AND super_admin together, and the two STAFF_ROLES copies include super_admin", () => {
    const apc = read("src/lib/admin-player-command.functions.ts");
    for (const m of apc.matchAll(/assertStaffRole\(supabase, actorId, \[([^\]]*)\]\)/g)) {
      if (m[1].includes('"admin"')) expect(m[1], "list with admin").toContain('"super_admin"');
    }
    expect(read("src/lib/admin/onboarding-diagnostics.functions.ts")).toContain('"super_admin"');
    expect(read("src/lib/admin/xp-audit.functions.ts")).toContain('"super_admin"');
  });

  it("the admin nav-prefs gate includes super_admin alongside admin, and keeps the scoped staff it already admitted", () => {
    const src = read("src/lib/admin-nav-prefs.functions.ts");
    // The shell admits every staff role, and store/moderation staff keep their own pinned tabs,
    // so the scoped roles stay. The admin authority set is added: it was refused before this fix.
    expect(src).toContain("...ADMIN_AUTHORITY_ROLES");
    expect(src).toContain('"store_manager", "moderator"');
    expect(src).not.toMatch(/r === "admin" \|\| r === "store_manager"/);
  });

  it("the paid-delivery and wishlist-alert role gates read the shared admin set, not a copied pair", () => {
    expect(read("src/lib/store-paid-delivery.server.ts")).toContain(".in(\"role\", ADMIN_AUTHORITY_ROLES)");
    expect(read("src/lib/store-paid-delivery.server.ts")).not.toContain('.in("role", ["admin", "super_admin"])');
    expect(read("src/lib/wishlist-admin.functions.ts")).toContain(".in(\"role\", ADMIN_AUTHORITY_ROLES)");
    expect(read("src/lib/wishlist-admin.functions.ts")).not.toContain('.in("role", ["admin", "super_admin"])');
  });

  it("the client admin gate and the server share one role set in a pure module", () => {
    expect(read("src/lib/admin-authority-roles.ts")).toContain('["admin", "super_admin"]');
    expect(read("src/lib/use-is-admin.ts")).toContain('import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";');
    expect(read("src/lib/require-admin.server.ts")).toContain('from "@/lib/admin-authority-roles"');
  });
});
