import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

/**
 * 005 capability matrix — registration + super_admin answers (code side).
 *
 *  - Registration is 103 tools (65 at 005; 015 T042 added five `store-*` tools and
 *    T073 added `competition-staff-action`; 016 added 8 `host-*` + 3 `store-*`); the nine underscore-prefixed helper
 *    modules (`_admin`, `_admin-audit`, `_admin-pulse`, `_mask`, `_prayer-context`, `_staff`,
 *    `_store-catalog-guard`, `_store-publish-confirm`, `_import-status`) must NEVER be registered as
 *    tools. Pinned here so adding/removing a tool is a conscious, reviewed act.
 *  - T032 (code half): `has_role` is EXACT match
 *    (`role = _role`, migration 20260510163628 lines 44-51), so
 *    `requireAdmin` (checks 'admin' only, `_admin.ts:44`) refuses a pure
 *    super_admin. Tools on `requireStaff` loop the role list (which includes
 *    super_admin) and are unaffected. The live `SELECT prosrc` + role census
 *    stay owner-gated; this file pins the code-side consequences.
 */
// 021 G2 registers store_delete_product (T039): 107 -> 108. T043 adds store_create_digital_upload and T044 adds
// store_manage_product_packages: 108 -> 110 (T045). Spec 022 T051 adds admin_user_activity_timeline; T052 adds admin_live_pulse and admin_recent_signups; T053 adds admin_errors: 114.
describe("005/015: MCP registry is 114 tools, helpers unregistered", () => {
  it("exactly 114 tool modules imported, none underscore-prefixed", () => {
    const src = readFileSync("src/lib/mcp/index.ts", "utf8");
    const imports = [...src.matchAll(/from "\.\/tools\/([^"]+)"/g)].map((m) => m[1]);
    expect(imports).toHaveLength(114);
    expect(imports.filter((n) => n.startsWith("_"))).toEqual([]);
  });

  it("the nine helper modules exist and stay out of the registry", () => {
    const helpers = ["_admin", "_admin-audit", "_admin-pulse", "_mask", "_prayer-context", "_import-status", "_staff", "_store-catalog-guard", "_store-publish-confirm"];
    const onDisk = readdirSync("src/lib/mcp/tools");
    for (const h of helpers) {
      expect(onDisk).toContain(`${h}.ts`);
      const src = readFileSync("src/lib/mcp/index.ts", "utf8");
      expect(src).not.toContain(`./tools/${h}`);
    }
  });
});

describe("005 T032 code half: requireAdmin is admin-exact, requireStaff loops roles", () => {
  it("has_role compares exact (migration source)", () => {
    const m = readFileSync(
      "supabase/migrations/20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql",
      "utf8",
    );
    expect(m).toMatch(/where user_id = _user_id and role = _role/);
    const forward = readFileSync("supabase/migrations/20261017090000_has_role_admin_superset.sql", "utf8");
    expect(forward).toMatch(/_role = 'admin'::public\.app_role and role = 'super_admin'::public\.app_role/);
    expect(forward).toContain("grant execute on function public.has_role(uuid, public.app_role) to anon, authenticated");
  });

  it("requireAdmin checks admin, then falls back to super_admin in code (T028, FR-011)", () => {
    const guard = readFileSync("src/lib/mcp/tools/_admin.ts", "utf8");
    expect(guard).toContain('_role: "admin"');
    // The MCP gate inherits super_admin itself, so it does not depend on the database superset.
    expect(guard).toContain('_role: "super_admin"');
    // requireStaff loops an explicit list INCLUDING super_admin.
    const staff = readFileSync("src/lib/mcp/tools/_staff.ts", "utf8");
    expect(staff).toContain('"super_admin"');
  });
});
