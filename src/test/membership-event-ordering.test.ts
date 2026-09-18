import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { extractProviderEventTime } from "@/lib/provider-amount-check";

/**
 * Membership event-ordering invariants (migration 20260918120000 + handler).
 *
 * Out-of-order provider delivery could flip a just-renewed membership back
 * with a stale cancel/past_due. The fix keys ordering on the provider's OWN
 * event time (HitPay docs: updated_at/closed_at/created_at) — parsed, never
 * fabricated — and the RPC skips stale non-active transitions only when
 * both sides carry time. DB-level ordering cases (active-then-stale-cancel
 * etc.) require a live Postgres and are specified in the cutover packet's
 * post-deploy proof matrix; these tests lock the parse contract and the
 * migration structure that the live proof will exercise.
 */
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const MIG = "supabase/migrations/20260918120000_membership_event_ordering.sql";

describe("provider event-time parsing", () => {
  it("prefers updated_at, then closed_at, then created_at", () => {
    expect(
      extractProviderEventTime({
        created_at: "2026-02-13T11:31:54+08:00",
        updated_at: "2026-02-13T11:31:55+08:00",
        closed_at: "2026-02-13T11:31:54+08:00",
      }),
    ).toBe("2026-02-13T03:31:55.000Z");
    expect(
      extractProviderEventTime({ created_at: "2026-02-13T11:31:54+08:00" }),
    ).toBe("2026-02-13T03:31:54.000Z");
  });

  it("returns null for absent, garbage, or non-object payloads (never fabricated)", () => {
    expect(extractProviderEventTime(null)).toBeNull();
    expect(extractProviderEventTime(undefined)).toBeNull();
    expect(extractProviderEventTime({})).toBeNull();
    expect(extractProviderEventTime({ updated_at: "not-a-date" })).toBeNull();
    expect(extractProviderEventTime({ updated_at: 12345 })).toBeNull();
    expect(extractProviderEventTime({ created_at: "2026-13-45T99:99:99Z" })).toBeNull();
  });
});

describe("ordering migration structure", () => {
  it("adds nullable evidence columns without breaking existing rows", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS provider_time/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS tier/);
  });

  it("keeps the 9-arg call shape working via a defaulted 10th param", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/_provider_time timestamptz DEFAULT NULL/);
    expect(sql).toMatch(/DROP FUNCTION IF EXISTS public\.apply_membership_event\(/);
  });

  it("skips stale non-active transitions only with time on both sides", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/_status IN \('past_due','cancelled'\) AND _provider_time IS NOT NULL/);
    expect(sql).toMatch(/provider_time > _provider_time/);
    expect(sql).toMatch(/'skipped', 'stale'/);
  });

  it("stores tier per event row so the guard matches (user, tier) exactly", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/AND tier = _tier/);
  });

  it("preserves idempotency, active-extension, and service_role-only grants", () => {
    const sql = read(MIG);
    expect(sql).toMatch(/unique_violation/);
    expect(sql).toMatch(/GREATEST\(_existing\.period_end, _now\)/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.apply_membership_event/);
    expect(sql).toMatch(/TO service_role/);
  });
});
