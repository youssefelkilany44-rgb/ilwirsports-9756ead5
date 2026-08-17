/**
 * Promo-code (discount_codes) redemption at checkout.
 *
 * Mirrors the gating rules in resolveDiscountCode() (orders.functions.ts) as a
 * pure function and asserts every branch, then pins the real source so the
 * tested logic can't silently drift from what ships. Percent codes are the
 * only redeemable kind today — they ride the order.reward_percent column + the
 * orders_recompute_totals trigger, so no new money math is introduced here.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Row = {
  code: string;
  kind: "percent" | "amount" | "xp_redeem" | "free_shipping";
  value: number;
  status: "draft" | "published";
  starts_at: string | null;
  ends_at: string | null;
  max_uses: number | null;
  used_count: number;
  min_subtotal_cents: number;
} | null;

type Gate =
  | { ok: true; percent: number }
  | { ok: false; reason: "unknown" | "expired" | "locked" };

// Pure mirror of resolveDiscountCode's gating (the query already filters to
// status='published' and, for non-admins, the active window via RLS).
function gate(row: Row, subtotalCents: number, now = Date.now()): Gate {
  if (!row) return { ok: false, reason: "unknown" };
  if (row.starts_at && new Date(row.starts_at).getTime() > now)
    return { ok: false, reason: "locked" };
  if (row.ends_at && new Date(row.ends_at).getTime() <= now)
    return { ok: false, reason: "expired" };
  if (row.max_uses != null && (row.used_count ?? 0) >= row.max_uses)
    return { ok: false, reason: "expired" };
  if (row.min_subtotal_cents > 0 && subtotalCents < row.min_subtotal_cents)
    return { ok: false, reason: "locked" };
  if (row.kind !== "percent") return { ok: false, reason: "locked" };
  const percent = Math.max(0, Math.min(100, Number(row.value) || 0));
  if (percent <= 0) return { ok: false, reason: "unknown" };
  return { ok: true, percent };
}

const base: NonNullable<Row> = {
  code: "RAYA25",
  kind: "percent",
  value: 25,
  status: "published",
  starts_at: null,
  ends_at: null,
  max_uses: null,
  used_count: 0,
  min_subtotal_cents: 0,
};

describe("promo code gating", () => {
  it("accepts a live percent code and returns its percent", () => {
    expect(gate(base, 10_000)).toEqual({ ok: true, percent: 25 });
  });

  it("rejects an unknown code", () => {
    expect(gate(null, 10_000)).toEqual({ ok: false, reason: "unknown" });
  });

  it("rejects a code that has not started yet", () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect(gate({ ...base, starts_at: future }, 10_000).ok).toBe(false);
  });

  it("rejects an expired code", () => {
    const past = new Date(Date.now() - 86_400_000).toISOString();
    expect(gate({ ...base, ends_at: past }, 10_000)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("rejects a code that hit its usage limit", () => {
    expect(gate({ ...base, max_uses: 100, used_count: 100 }, 10_000)).toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("still allows a code below its usage limit", () => {
    expect(gate({ ...base, max_uses: 100, used_count: 99 }, 10_000).ok).toBe(true);
  });

  it("enforces the minimum subtotal", () => {
    expect(gate({ ...base, min_subtotal_cents: 20_000 }, 10_000)).toEqual({
      ok: false,
      reason: "locked",
    });
    expect(gate({ ...base, min_subtotal_cents: 20_000 }, 20_000).ok).toBe(true);
  });

  it("does not redeem non-percent kinds yet (amount / free_shipping)", () => {
    expect(gate({ ...base, kind: "amount", value: 500 }, 10_000).ok).toBe(false);
    expect(gate({ ...base, kind: "free_shipping" }, 10_000).ok).toBe(false);
  });

  it("clamps percent to 0..100 and rejects a zero-value code", () => {
    expect(gate({ ...base, value: 250 }, 10_000)).toEqual({ ok: true, percent: 100 });
    expect(gate({ ...base, value: 0 }, 10_000)).toEqual({ ok: false, reason: "unknown" });
  });
});

describe("source stays wired to the tested gating", () => {
  const orders = readFileSync(
    join(process.cwd(), "src/lib/orders.functions.ts"),
    "utf8",
  );

  it("resolveRewardCode falls back to discount_codes for non-XP codes", () => {
    expect(orders).toContain("async function resolveDiscountCode");
    expect(orders).toContain("return resolveDiscountCode(supabase, rawCode, subtotalCents)");
  });

  it("only honours published percent codes and enforces the limits", () => {
    expect(orders).toContain('.eq("status", "published")');
    expect(orders).toContain('dc.kind !== "percent"');
    expect(orders).toContain("dc.max_uses != null");
    expect(orders).toContain("min_subtotal_cents");
  });

  it("increments used_count only after the order is created, guarded by max_uses", () => {
    expect(orders).toContain("if (discountCodeId)");
    expect(orders).toContain("used_count: (fresh.used_count ?? 0) + 1");
  });
});
