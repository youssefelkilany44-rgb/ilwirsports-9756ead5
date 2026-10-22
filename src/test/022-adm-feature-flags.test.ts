/**
 * 022 / lane ADM / T072 (FR-032) — feature flags are written by the server.
 *
 * The page upserted `feature_flags` with the BROWSER client, so the only gate on
 * a switch that changes what every member sees was whatever RLS allowed, there
 * was no audit row, and `updated_by` came from a client-side id.
 *
 * These assertions are structural on purpose: the defect is WHERE the write
 * happens, and a render test of the happy path would not see it.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const ROUTE = readFileSync("src/routes/admin.features.tsx", "utf8");
const FN = readFileSync("src/lib/feature-flags.functions.ts", "utf8");

describe("the browser no longer writes feature flags", () => {
  it("has zero client-side upserts on feature_flags", () => {
    expect(ROUTE).not.toMatch(/from\("feature_flags"\)\s*\.upsert/);
  });

  it("sends every write through the one server function", () => {
    expect(ROUTE).toContain("useServerFn(setFeatureFlags)");
    expect(ROUTE).toMatch(/async function writeFlags\(/);
    // save / quickToggle / bulkSet all call it.
    expect((ROUTE.match(/await writeFlags\(/g) ?? []).length).toBe(3);
  });

  it("no longer derives updated_by from a client user id", () => {
    expect(ROUTE).not.toContain("getClientUserId");
    expect(ROUTE).not.toMatch(/updated_by:\s*__uid/);
  });
});

describe("the server function is the authority", () => {
  it("authenticates the caller", () => {
    expect(FN).toContain("requireSupabaseAuth");
  });

  it("re-checks the admin role in the database, with the method bound", () => {
    expect(FN).toMatch(/rpc\("has_role",\s*\{\s*_user_id:\s*userId,\s*_role:\s*"admin"\s*\}\)/);
    // 021 D4-F2: an unbound supabase method throws "reading 'rest'".
    expect(FN).toContain("supabaseAdmin.rpc.bind(supabaseAdmin)");
    expect(FN).not.toMatch(/const rpc = supabaseAdmin\.rpc;/);
  });

  it("refuses a non-admin with a readable message", () => {
    expect(FN).toContain('throw new Error("Admin access required")');
  });

  it("writes updated_by from the session, never the request body", () => {
    expect(FN).toMatch(/updated_by:\s*userId/);
    expect(FN).not.toMatch(/updated_by:\s*(data|input)\./);
  });

  it("audits once per call, not once per flag", () => {
    expect(FN).toContain('action: "admin.feature_flags_update"');
    expect((FN.match(/store_audit_log"\)\s*\.insert/g) ?? []).length).toBe(1);
  });

  it("caps a bulk write so one call cannot rewrite the whole table", () => {
    expect(FN).toMatch(/\.max\(50\)/);
  });

  it("never lets an audit failure block the change it records", () => {
    expect(FN).toMatch(/audit write failed/);
    expect(FN).not.toMatch(/if \(auditError\) throw/);
  });
});
