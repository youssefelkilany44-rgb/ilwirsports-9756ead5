import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import {readMcpSourceManifestParity} from "./support/mcp-source-manifest-parity";

/**
 * 005 capability matrix — registration + super_admin answers (code side).
 *
 *  - Authored tool names, explicit registry entries and committed manifest names
 *    must agree exactly. Underscore-prefixed helper
 *    modules (`_admin`, `_admin-audit`, `_admin-pulse`, `_mask`, `_prayer-context`, `_staff`,
 *    `_store-catalog-guard`, `_safe-store-error`) must NEVER be registered as
 *    tools. Pinned here so adding/removing a tool is a conscious, reviewed act.
 *  - T032 (code half): `has_role` is EXACT match
 *    (`role = _role`, migration 20260510163628 lines 44-51), so
 *    `requireAdmin` (checks 'admin' only, `_admin.ts:44`) refuses a pure
 *    super_admin. Tools on `requireStaff` loop the role list (which includes
 *    super_admin) and are unaffected. The live `SELECT prosrc` + role census
 *    stay owner-gated; this file pins the code-side consequences.
 */
describe("005/015: MCP registry matches authored source and committed manifest", () => {
  it("registers every authored tool exactly once without exposing helpers", () => {
    const parity = readMcpSourceManifestParity();
    expect(parity.errors, parity.errors.join("\n")).toEqual([]);
    expect(parity.authoredNames).toEqual(parity.registeredNames);
    expect(parity.registeredNames).toEqual(parity.manifestNames);
    expect(parity.registeredNames).toContain("echo");
    const src = readFileSync("src/lib/mcp/index.ts", "utf8");
    const imports = [...src.matchAll(/from "\.\/tools\/([^"]+)"/g)].map((m) => m[1]);
    const expected=readdirSync("src/lib/mcp/tools").filter(n=>n.endsWith(".ts")&&!n.startsWith("_")).map(n=>n.slice(0,-3)).sort();
    expect([...imports].sort()).toEqual(expected);
    expect(imports.filter((n) => n.startsWith("_"))).toEqual([]);
    expect(new Set(imports).size).toBe(expected.length);
  });

  it("server-only import status helper exists outside the tool registry", () => {
    const registry = readFileSync("src/lib/mcp/index.ts", "utf8");
    expect(existsSync("src/lib/mcp/import-status.server.ts")).toBe(true);
    expect(registry).not.toContain("./import-status.server");
    expect(registry).not.toContain("./tools/_import-status");
  });

  it("the established helper modules exist and stay out of the registry", () => {
    const helpers = ["_admin", "_admin-audit", "_admin-pulse", "_mask", "_prayer-context", "_safe-store-error", "_staff", "_store-catalog-guard"];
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
    const compactGuard = guard.replace(/\s+/g, "");
    // Both exact roles are tried by the deployed guard; neither is inferred from truthy data.
    expect(compactGuard).toContain('for(constroleof["admin","super_admin"]asconst)');
    expect(compactGuard).toContain('sb.rpc("has_role",{_user_id:userId,_role:role})');
    expect(compactGuard).toContain('typeofdata!=="boolean"');
    expect(compactGuard).toContain("if(data===true)");
    // requireStaff loops an explicit list INCLUDING super_admin.
    const staff = readFileSync("src/lib/mcp/tools/_staff.ts", "utf8");
    expect(staff).toContain('"super_admin"');
  });
});
