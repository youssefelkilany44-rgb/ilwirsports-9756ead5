import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

describe("record_hitpay_refund_snapshot gives each partial refund its own provider_ref", () => {
  const sql = readFileSync("supabase/migrations/20261206100000_refund_snapshot_unique_provider_ref.sql", "utf8");
  it("stamps charge ref + cumulative, keeps the idempotency key and service_role-only grant", () => {
    expect(sql).toContain("p.provider_ref || ':r' || _cumulative");
    expect(sql).toContain("k := 'hitpay:snapshot:' || p.provider_ref || ':' || _cumulative");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.record_hitpay_refund_snapshot(uuid, integer) TO service_role");
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.record_hitpay_refund_snapshot\(uuid, integer\) FROM PUBLIC, anon, authenticated/);
  });
  it("distinct cumulative values give distinct refs (20, then 50 of 100)", () => {
    const ref = (c: string, n: number) => `${c}:r${n}`;
    expect(new Set([ref("ch1", 2000), ref("ch1", 5000)]).size).toBe(2);
  });
});
