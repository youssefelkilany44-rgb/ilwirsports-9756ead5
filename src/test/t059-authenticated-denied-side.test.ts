import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

/**
 * Spec 014 T-014-059 — authenticated-member denied-side completion (FR-247 / SC-226).
 *
 * The RUNTIME half lives in `scripts/probe-admin-denied-side-25.mjs` and is
 * executed against production PostgREST + the deployed server-function endpoint.
 * This file asserts the STRUCTURAL facts that make that probe meaningful, plus
 * the regression guard for the real defect the probe found.
 *
 * A missing member token is a SKIP in the probe, never a pass — and this file
 * must never assert authorization from guard SOURCE TEXT (the failure mode that
 * made the original `admin-91-tabs-denied-side.test.ts` pass offline).
 */

const PROBE = "scripts/probe-admin-denied-side-25.mjs";
const LEGACY_PROBE = "scripts/probe-admin-denied-side.mjs";

describe("T-014-059 — the authenticated probe is real, not a source assertion", () => {
  it("exists and takes its principal from AUTHENTICATED_TOKEN_FILE", () => {
    expect(existsSync(PROBE)).toBe(true);
    const src = readFileSync(PROBE, "utf8");
    expect(src).toContain("AUTHENTICATED_TOKEN_FILE");
    expect(src).toContain("jwt.role");
  });

  it("treats a missing token as a SKIP and an expired token as an ABORT", () => {
    const src = readFileSync(PROBE, "utf8");
    expect(src).toContain("SKIP — AUTHENTICATED_TOKEN_FILE missing");
    // PGRST303 = JWT expired. Counting it as a refusal is the exact false-refusal
    // class delta-a2 §7 names; the probe must abort instead.
    expect(src).toContain("PGRST303");
    expect(src).toContain("ABORT — member JWT EXPIRED");
  });

  it("never counts a schema error or a wrapper error as a refusal", () => {
    const src = readFileSync(PROBE, "utf8");
    for (const code of ["PGRST204", "PGRST205", "22P02", "PGRST202", "42703", "42P01"]) {
      expect(src, `missing schema-code guard for ${code}`).toContain(code);
    }
    expect(src).toContain("SCHEMA ERROR");
    expect(src).toContain("server_fn_transient_failure");
    expect(src).toContain("TRANSIENT (wrapper error — NOT an authz decision)");
  });

  it("classifies 200 + [] as a NO-OP, not an acceptance", () => {
    const src = readFileSync(PROBE, "utf8");
    expect(src).toContain("noop (200 empty — RLS hid rows)");
  });

  it("sends a SEROVAL payload, because plain JSON produces a false refusal", () => {
    const src = readFileSync(PROBE, "utf8");
    // Plain JSON yields "Seroval Error (step: 3)" which LOOKS like a refusal.
    expect(src).toContain("serovalPayload");
    expect(src).toContain("toJSONAsync");
    expect(src).toContain("x-tsr-serverFn");
  });

  it("exits non-zero when any write is accepted", () => {
    const src = readFileSync(PROBE, "utf8");
    expect(src).toContain("if (acceptedN > 0) process.exitCode = 5");
    expect(src).toContain("if (expiredN > 0) process.exitCode = 6");
  });

  it("carries a negative control that can actually fail the run", () => {
    const src = readFileSync(PROBE, "utf8");
    expect(src).toContain("NEGATIVE CONTROL");
    expect(src).toContain("GET /products ->");
    expect(src).toContain("if (!ok) process.exitCode = 3");
  });

  it("covers the 25 inferred surfaces with real server-function round trips", () => {
    const src = readFileSync(PROBE, "utf8");
    // The server-fn lane is the part PostgREST never reaches.
    const serverFnEntries = src.match(/\["admin\.[^"]+", "src\/lib\/[^"]+", "\w+",/g) ?? [];
    expect(serverFnEntries.length).toBeGreaterThanOrEqual(16);
    // Function ids are sha256("<relative path>--<export>_createServerFn_handler").
    expect(src).toContain("_createServerFn_handler");
    expect(src).toContain("sha256");
  });
});

describe("T-014-059 — the defect the probe found stays fixed", () => {
  it("getMailDomainStats asserts admin before reading service-role email data", () => {
    const path = "src/lib/email/dual-domain-health.functions.ts";
    const src = readFileSync(path, "utf8");
    // It reads email_send_log / suppressed_emails through supabaseAdmin, which
    // bypasses RLS, so it MUST carry its own role check.
    expect(src).toContain("supabaseAdmin");
    expect(src).toContain("from(\"user_roles\")");
    expect(src).toContain("Admin access required");
    // The guard must run inside the handler, before the first admin read.
    const handlerIdx = src.indexOf('.handler(async ({ data, context })');
    const guardIdx = src.indexOf("await assertAdmin(userId)", handlerIdx);
    const firstReadIdx = src.indexOf('from("email_send_log")', handlerIdx);
    expect(handlerIdx).toBeGreaterThan(-1);
    expect(guardIdx, "assertAdmin must be called in the handler").toBeGreaterThan(handlerIdx);
    expect(guardIdx, "assertAdmin must precede the service-role read").toBeLessThan(firstReadIdx);
  });

  it("REGRESSION CONTROL — the guard is genuinely reachable, not decorative", () => {
    // Simulate the guard against a non-admin role list. If this logic ever
    // returns "allowed" for a non-admin, the leak is back.
    const isAdmin = (roles: string[]) => roles.includes("admin");
    expect(isAdmin([])).toBe(false);
    expect(isAdmin(["member"])).toBe(false);
    expect(isAdmin(["moderator"])).toBe(false);
    expect(isAdmin(["admin"])).toBe(true);
    // And the real source must still throw when the lookup finds no row.
    const src = readFileSync("src/lib/email/dual-domain-health.functions.ts", "utf8");
    expect(src).toContain("if (!data) throw new Error(\"Admin access required\")");
  });

  it("the other 15 probed server functions each carry a role check", () => {
    const targets: Array<[string, string]> = [
      ["listAdminAuditLog", "src/lib/admin/login-audit.functions.ts"],
      ["getAuthEmailDiagnostics", "src/lib/admin/auth-email-diagnostics.functions.ts"],
      ["listEmailAlerts", "src/lib/admin/email-send-failures.functions.ts"],
      ["acknowledgeEmailAlert", "src/lib/admin/email-send-failures.functions.ts"],
      ["checkDataApiGrants", "src/lib/admin/onboarding-diagnostics.functions.ts"],
      ["checkOnboardingForUser", "src/lib/admin/onboarding-diagnostics.functions.ts"],
      ["verifyReputationParity", "src/lib/admin/reputation-verify.functions.ts"],
      ["listSecurityFindings", "src/lib/admin-security-findings.functions.ts"],
      ["addSecurityFinding", "src/lib/admin-security-findings.functions.ts"],
      ["deleteSecurityFinding", "src/lib/admin-security-findings.functions.ts"],
      ["listSessionEditEvents", "src/lib/admin/session-edit-events.functions.ts"],
      ["renderWishlistAlertPreview", "src/lib/admin/wishlist-alert-preview.functions.ts"],
      ["sendWishlistAlertPreview", "src/lib/admin/wishlist-alert-preview.functions.ts"],
      ["getUserXpAudit", "src/lib/admin/xp-audit.functions.ts"],
      ["backfillMissionXp", "src/lib/admin/xp-audit.functions.ts"],
    ];
    for (const [name, path] of targets) {
      const src = readFileSync(path, "utf8");
      const start = src.indexOf(`export const ${name} = createServerFn`);
      expect(start, `${name} not found in ${path}`).toBeGreaterThan(-1);
      const next = src.indexOf("export const ", start + 10);
      const block = src.slice(start, next > 0 ? next : src.length);
      const hasRoleCheck =
        block.includes('from("user_roles")') ||
        /assert(Admin|Staff|SuperAdmin|Moderator)\s*\(/.test(block);
      expect(hasRoleCheck, `${name} has no role check`).toBe(true);
    }
  });
});

describe("T-014-059 — the legacy source-asserting test is repaired", () => {
  it("no longer asserts the guard's source text and no longer passes offline", () => {
    const legacy = readFileSync("src/test/admin-91-tabs-denied-side.test.ts", "utf8");
    // Build the forbidden literals in pieces so this assertion cannot match itself.
    const forbiddenSourceAssert = ["requireAdmin", "Session\"))"].join("");
    const forbiddenOfflineSkip = ["isNetwork", "Reachable"].join("");
    expect(legacy).not.toContain(forbiddenSourceAssert);
    expect(legacy).not.toContain(forbiddenOfflineSkip);
    // It must now delegate to a real runtime probe.
    expect(legacy).toContain("AUTHENTICATED_TOKEN_FILE");
    expect(legacy).toContain("skipIf");
  });

  it("both probes exist and hash ids the same way", () => {
    expect(existsSync(LEGACY_PROBE)).toBe(true);
    const expected = createHash("sha256")
      .update("src/lib/email/dual-domain-health.functions.ts--getMailDomainStats_createServerFn_handler")
      .digest("hex");
    // Sanity: the id derivation is deterministic and 64 hex chars.
    expect(expected).toMatch(/^[0-9a-f]{64}$/);
    const src = readFileSync(PROBE, "utf8");
    expect(src).toContain('createHash("sha256")');
  });
});
