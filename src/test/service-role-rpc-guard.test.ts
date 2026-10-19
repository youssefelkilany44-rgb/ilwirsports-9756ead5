import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";

/**
 * Migration 20260704045941 moved a set of SECURITY DEFINER functions into a
 * service-role-only list and ran, for each one:
 *
 *   REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated;
 *   GRANT  EXECUTE ... TO service_role;
 *
 * Two call sites kept invoking `verification_stats` with the caller's own
 * (authenticated) client, so the admin Payments Health page failed with
 * "permission denied for function verification_stats" for every admin.
 *
 * The previous generation of this kind of test asserted that a file *contained*
 * the right string — which passes even while a second, wrong expression sits
 * three lines below it. So this asserts the opposite: that NO source file
 * reaches a service-role-only function through a non-admin client.
 */

const LIB = join(process.cwd(), "src", "lib");
const ROUTES = join(process.cwd(), "src", "routes");

/** Read the service-role-only function names straight from the migration. */
function serviceRoleOnlyFunctions(): string[] {
  const sql = readFileSync(
    join(
      process.cwd(),
      "supabase",
      "migrations",
      "20260704045941_f8d77908-3216-47ee-9217-3ecd8d4fae27.sql",
    ),
    "utf8",
  );
  const block = sql.slice(sql.indexOf("service_only text[] := ARRAY["));
  const arr = block.slice(0, block.indexOf("];"));
  return Array.from(arr.matchAll(/'([a-z_]+)'/g)).map((m) => m[1]);
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(p));
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes(".test.")) out.push(p);
  }
  return out;
}

const FILES = [...sourceFiles(LIB), ...sourceFiles(ROUTES)];

describe("service-role-only RPCs are never called with a user client", () => {
  const serviceOnly = serviceRoleOnlyFunctions();

  it("reads a non-trivial function list from the migration", () => {
    // Cannot pass vacuously: if the parse breaks, this fails loudly.
    expect(serviceOnly.length).toBeGreaterThan(10);
    expect(serviceOnly).toContain("verification_stats");
  });

  /**
   * Call sites that reach a service-role-only function through a client taken
   * from the request context (i.e. the caller's own `authenticated` session).
   *
   * `verification_stats` was PROVEN broken in production — the admin Payments
   * Health page returned "permission denied for function verification_stats" —
   * and is fixed. `refresh_venue_signals` is fixed too: it already asserted
   * admin before the call, so elevating it changes no security boundary.
   *
   * The rest are SUSPECTS, not confirmed failures. The migration only revoked
   * functions that are SECURITY DEFINER and not owned by a trigger, and that
   * condition cannot be evaluated from the repo — it needs the live catalog.
   * Elevating them blind would trade a possible "permission denied" for a
   * certain loss of an RLS boundary, so they are recorded here instead.
   *
   * This list may SHRINK (someone verified and fixed one) but must never GROW:
   * a new entry means a new call site was written against a revoked grant.
   */
  const KNOWN_USER_CLIENT_CALLS = [
    "admin_broadcast_notification",
    "award_xp",
    "create_notification",
    "deploy_store_live",
    "rollback_store_version",
  ];

  /** Receivers that are service-role clients under a local alias. */
  const SERVICE_ROLE_RECEIVERS = new Set(["supabaseAdmin", "admin"]);

  /** Files that build their own service-role client from the service key. */
  function usesOwnServiceRoleClient(src: string): boolean {
    return src.includes("SUPABASE_SERVICE_ROLE_KEY") && src.includes("createClient(");
  }

  function findUserClientRpcCalls(): Array<{ file: string; receiver: string; fn: string }> {
    const hits: Array<{ file: string; receiver: string; fn: string }> = [];
    for (const file of FILES) {
      const src = readFileSync(file, "utf8");
      if (usesOwnServiceRoleClient(src)) continue;
      for (const fn of serviceOnly) {
        for (const quote of ['"', "'", "`"]) {
          const needle = `.rpc(${quote}${fn}${quote}`;
          let at = src.indexOf(needle);
          while (at !== -1) {
            let i = at - 1;
            while (i >= 0 && (/[A-Za-z0-9_$]/.test(src[i]))) i -= 1;
            const receiver = src.slice(i + 1, at);
            if (receiver && !SERVICE_ROLE_RECEIVERS.has(receiver)) {
              hits.push({ file: file.replace(process.cwd(), ""), receiver, fn });
            }
            at = src.indexOf(needle, at + 1);
          }
        }
      }
    }
    return hits;
  }

  it("no longer calls verification_stats or refresh_venue_signals with a user client", () => {
    const fixed = findUserClientRpcCalls().filter(
      (h) => h.fn === "verification_stats" || h.fn === "refresh_venue_signals",
    );
    expect(fixed).toEqual([]);
  });

  it("introduces no NEW service-role-only call through a user client", () => {
    const unexpected = findUserClientRpcCalls()
      .map((h) => h.fn)
      .filter((fn) => !KNOWN_USER_CLIENT_CALLS.includes(fn));
    expect(Array.from(new Set(unexpected))).toEqual([]);
  });

  it("still detects the known suspects, so the scan is not silently broken", () => {
    // If the scanner stops finding anything, the two tests above pass vacuously.
    expect(findUserClientRpcCalls().length).toBeGreaterThan(0);
  });

  it("scanned a realistic number of source files", () => {
    expect(FILES.length).toBeGreaterThan(200);
  });
});

describe("elevating to service role is paired with an admin check", () => {
  it("getVerificationStats gates on an admin role before reading with service role", () => {
    const src = readFileSync(join(LIB, "payments-flow.functions.ts"), "utf8");
    const start = src.indexOf("export const getVerificationStats");
    expect(start).toBeGreaterThan(-1);
    const handler = src.slice(start, src.indexOf("export const", start + 10));

    // The gate must run before the elevated read, not merely exist in the file.
    const gateAt = handler.indexOf("assertVerificationAdmin");
    const readAt = handler.indexOf("supabaseAdmin");
    expect(gateAt).toBeGreaterThan(-1);
    expect(readAt).toBeGreaterThan(-1);
    expect(gateAt).toBeLessThan(readAt);
  });

  it("the admin gate checks user_roles rather than trusting the session", () => {
    const src = readFileSync(join(LIB, "payments-flow.functions.ts"), "utf8");
    const start = src.indexOf("async function assertVerificationAdmin");
    expect(start).toBeGreaterThan(-1);
    const fn = src.slice(start, start + 600);
    expect(fn).toContain('.from("user_roles")');
    // Stale literal replaced: commit d8590b163 (spec021 ADM T026-T028, "one admin authority") moved every
    // admin gate onto the shared predicate so super_admin is admitted. The predicate's set is asserted here.
    expect(fn).toContain("hasAdminAuthority(");
    expect(ADMIN_AUTHORITY_ROLES).toEqual(expect.arrayContaining(["admin", "super_admin"]));
    expect(fn).toContain("throw");
  });

  it("evaluateVerificationAlerts still checks admin before its elevated read", () => {
    const src = readFileSync(join(LIB, "payments-alerts.functions.ts"), "utf8");
    const gateAt = src.indexOf('_role: "admin"');
    const readAt = src.indexOf('supabaseAdmin.rpc("verification_stats"');
    expect(gateAt).toBeGreaterThan(-1);
    expect(readAt).toBeGreaterThan(-1);
    expect(gateAt).toBeLessThan(readAt);
  });
});
