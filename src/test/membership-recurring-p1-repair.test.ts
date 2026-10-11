import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * P1-4 — cross-tier recurring recovery must not create duplicate billing.
 *
 * (…shape + caller contract pins above…)
 *
 * LOCAL_RUNTIME (2026-09-23, PGlite real-Postgres-engine transcript — Docker
 * Desktop was down, so the disposable-PG lease suite could not run here;
 * membership-issue5-provider-lease.test.ts remains the canonical
 * DISPOSABLE_POSTGRES proof in CI):
 *   OLD_CROSS_TIER: claim=create_provider + OLD_STALE_OTHER_STATE=failed
 *     (defect a reproduced: uncertain stale lease marked failed, lane freed
 *     for a second POST while the first may bill).
 *   OLD_STALE_LOCAL_LEDGER=needs_review
 *     (defect b reproduced: active ledger demoted without provider cancel).
 *   NEW_CROSS_NO_MARK: claim=create_provider(new lane intent) +
 *     stale_state=in_progress
 *     (uncertain lease holds — no second POST on its lane).
 *   NEW_CROSS_WITH_MARK: stale_state=failed
 *     (proven-absent lane releases).
 *   NEW_STALE_LOCAL: claim=in_progress + ledger=active
 *     (no demote, no second lane — switch_required on the ranked path once
 *     a same-lane intent exists; the bare claim funnels to in_progress).
 *   MARK_WRONG=lease_mismatch, MARK_RIGHT=ok
 *     (provenance is CAS-guarded to the lease token).
 */

const REPAIR = "supabase/migrations/20260923092000_membership_recurring_p1_repair.sql";
const BILLING = "src/lib/membership-billing.functions.ts";

function sql(f: string): string {
  return readFileSync(join(process.cwd(), f), "utf8");
}

describe("P1-4 recurring repair — migration shape", () => {
  it("repair file exists and is forward-only", () => {
    const src = sql(REPAIR);
    expect(src).toContain("mark_intent_provider_absent");
    expect(src).toContain("provider_outcome_proven_absent");
    expect(src).not.toMatch(/DROP TABLE|TRUNCATE/i);
  });

  it("(a) stale OTHER-lane release is gated on proven absence", () => {
    const src = sql(REPAIR);
    const idx = src.indexOf("COALESCE(i.provider_outcome_proven_absent, false) = true");
    expect(idx).toBeGreaterThan(-1);
    const block = src.slice(idx - 1500, idx + 300);
    expect(block).toContain("provider_creation_state = 'failed'");
    expect(block).toContain("NOT (i.tier = _tier AND i.cycle = _cycle)");
  });

  it("(b) the sibling loop never demotes: any other active row refuses", () => {
    const src = sql(REPAIR);
    const loopIdx = src.indexOf("FOR _sib IN");
    const loop = src.slice(loopIdx, loopIdx + 1500);
    expect(loop).toContain("switch_required");
    expect(loop).not.toContain("needs_review");
    expect(loop).not.toContain("auto-demoted");
  });

  it("the absence marker RPC is service_role-only and CAS-guarded", () => {
    const src = sql(REPAIR);
    expect(src).toContain("AND provider_creation_token = _lease_token");
    expect(src).toContain("AND provider_creation_state = 'in_progress'");
    expect(src).toMatch(/GRANT EXECUTE ON FUNCTION public\.mark_intent_provider_absent\(uuid,text\)\s*\n?\s*TO service_role/);
    expect(src).toMatch(/REVOKE ALL ON FUNCTION public\.mark_intent_provider_absent/);
  });

  it("the production-applied claim body is NOT edited by this branch", () => {
    const prod = sql("supabase/migrations/20260919120000_membership_canonical_recurring_binding.sql");
    expect(prod).not.toContain("provider_outcome_proven_absent");
    expect(prod).toContain("auto-demoted 2026-09-19");
  });
});

describe("P1-4 recurring repair — caller contract", () => {
  it("recoverByReference accepts the lease token and marks proven absence on zero matches", () => {
    const src = sql(BILLING);
    // FR-019-13 added a required mode after the token; the token stays nullable.
    expect(src).toMatch(/leaseToken\??: string \| null/);
    expect(src).toContain("mark_intent_provider_absent");
    expect(src).toContain("_lease_token: leaseToken");
  });

  it("the mark is best-effort: a marker failure never fails the checkout", () => {
    const src = sql(BILLING);
    const idx = src.indexOf("mark_intent_provider_absent");
    // The marker RPC call sits inside recoverByReference's zero-match arm;
    // widen the window to include the surrounding try/catch.
    const block = src.slice(Math.max(0, idx - 1200), idx + 1200);
    expect(block).toContain("catch");
    expect(block).toMatch(/Best-effort|best-effort/);
  });

  it("the recover path threads the holder token into recovery", () => {
    const src = sql(BILLING);
    // The intent's own mode follows the token (FR-019-13).
    expect(src).toMatch(/\}, email, token(, intentModeFor\(intentRow\))?\)/);
  });

  it("uncertain POST outcomes still recover by reference first (no blind POST)", () => {
    const src = sql(BILLING);
    expect(src).toContain("recoverAfterUncertain(intentRow, token)");
    // Network throw and unusable-reference both route to recovery.
    expect(src).toContain("return recoverAfterUncertain(intentRow, token);");
  });
});
