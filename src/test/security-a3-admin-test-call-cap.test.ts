import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const calls = readFileSync(resolve(process.cwd(), "src/lib/bland-calls.functions.ts"), "utf8");
const mig = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261205170000_security_a3_admin_test_call_cap_v1.sql"),
  "utf8",
);

describe("security A3: admin test-call cap", () => {
  it("reserves the call atomically instead of count then insert", () => {
    const handler = calls.slice(calls.indexOf("export const placeAdminTestCall"), calls.indexOf("export const getAdminTestCall"));
    expect(handler).toContain('"reserve_admin_test_call"');
    expect(handler).not.toContain('.insert({\n        admin_id');
    expect(handler.indexOf("reserve_admin_test_call")).toBeLessThan(handler.indexOf("callBland("));
    expect(handler.indexOf("test_call_requires_own_verified_phone")).toBeLessThan(handler.indexOf("reserve_admin_test_call"));
  });
  it("migration locks per admin, counts, inserts, and is service_role only", () => {
    expect(mig).toContain("pg_advisory_xact_lock");
    expect(mig).toContain("auth.role() IS DISTINCT FROM 'service_role'");
    expect(mig).toContain("TO service_role");
    expect(mig).toContain("REVOKE ALL ON FUNCTION public.reserve_admin_test_call(uuid, text, text, integer) FROM PUBLIC, anon, authenticated");
  });
  it("signed-in users can no longer write admin_test_calls directly", () => {
    expect(mig).toContain('DROP POLICY IF EXISTS "admin_test_calls admin insert"');
    expect(mig).toContain('DROP POLICY IF EXISTS "admin_test_calls admin update"');
    expect(mig).toContain("REVOKE INSERT, UPDATE, DELETE ON public.admin_test_calls FROM authenticated, anon");
  });
});
