/**
 * Security: auto_grant_referral_memberships lockdown (Lovable critical:
 * "Some actions can reach other users' records").
 *
 * Live database granted EXECUTE to `authenticated` on this SECURITY DEFINER
 * function, and its in-body guard relied on current_user, which is always the
 * definer owner (postgres) — so any signed-in user could insert active
 * plus-tier memberships (and admin_audit_log rows) at will.
 *
 * This suite pins the fix migration: EXECUTE revoked from PUBLIC/anon/
 * authenticated, granted only to service_role, and a guard that cannot be
 * bypassed by the definer-owner current_user semantics.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const MIG = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20261205000000_r175_sec_auto_grant_referral_memberships_lockdown_v1.sql",
  ),
  "utf8",
);

const SIG =
  "public.auto_grant_referral_memberships(integer, integer)";

describe("auto_grant_referral_memberships lockdown migration", () => {
  it("revokes EXECUTE from PUBLIC, anon and authenticated", () => {
    expect(MIG).toContain(`REVOKE EXECUTE ON FUNCTION ${SIG} FROM PUBLIC;`);
    expect(MIG).toContain(`REVOKE EXECUTE ON FUNCTION ${SIG} FROM anon;`);
    expect(MIG).toContain(
      `REVOKE EXECUTE ON FUNCTION ${SIG} FROM authenticated;`,
    );
  });

  it("grants EXECUTE to service_role only", () => {
    expect(MIG).toContain(`GRANT EXECUTE ON FUNCTION ${SIG} TO service_role;`);
    expect(MIG).not.toMatch(
      /GRANT EXECUTE ON FUNCTION public\.auto_grant_referral_memberships\([^)]*\) TO (?!service_role)/,
    );
  });

  it("drops the vacuous current_user guard", () => {
    const sql = MIG.split("\n")
      .filter((l) => !l.trimStart().startsWith("--"))
      .join("\n");
    expect(sql).not.toContain("current_user NOT IN");
    expect(sql).not.toContain("current_user IN");
  });

  it("guards on session_user + request JWT role instead", () => {
    expect(MIG).toContain("session_user <> 'postgres'");
    expect(MIG).toContain("auth.role() IS DISTINCT FROM 'service_role'");
    expect(MIG).toContain("public.has_role(auth.uid(), 'admin'::app_role)");
  });

  it("keeps the privileged writes inside the guarded function", () => {
    expect(MIG).toContain("INSERT INTO public.memberships");
    expect(MIG).toContain("INSERT INTO public.admin_audit_log");
    expect(MIG).toContain("SECURITY DEFINER");
  });
});
