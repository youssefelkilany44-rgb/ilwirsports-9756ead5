/**
 * Promo-code (discount_codes) redemption at checkout.
 *
 * Mirrors the gating rules in resolveDiscountCode() (orders.functions.ts) AND
 * the money math in the orders totals trigger (migration
 * 20260818160000_amount_freeship_promo) as pure functions, asserts every
 * branch, then pins the real sources so the tested logic can't silently drift
 * from what ships. Three redeemable kinds: percent (reward_percent), amount
 * (reward_amount_cents), free_shipping (reward_free_shipping).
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
  | { ok: true; percent: number; amountCents: number; freeShipping: boolean }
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
  if (row.kind === "percent") {
    const percent = Math.max(0, Math.min(100, Number(row.value) || 0));
    if (percent <= 0) return { ok: false, reason: "unknown" };
    return { ok: true, percent, amountCents: 0, freeShipping: false };
  }
  if (row.kind === "amount") {
    const amountCents = Math.max(0, Math.round(Number(row.value) || 0));
    if (amountCents <= 0) return { ok: false, reason: "unknown" };
    return { ok: true, percent: 0, amountCents, freeShipping: false };
  }
  if (row.kind === "free_shipping") {
    return { ok: true, percent: 0, amountCents: 0, freeShipping: true };
  }
  return { ok: false, reason: "locked" }; // xp_redeem etc.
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
    expect(gate(base, 10_000)).toEqual({
      ok: true,
      percent: 25,
      amountCents: 0,
      freeShipping: false,
    });
  });

  it("accepts a fixed-amount code (value = cents)", () => {
    expect(gate({ ...base, kind: "amount", value: 500 }, 10_000)).toEqual({
      ok: true,
      percent: 0,
      amountCents: 500,
      freeShipping: false,
    });
  });

  it("accepts a free-shipping code", () => {
    expect(gate({ ...base, kind: "free_shipping" }, 10_000)).toEqual({
      ok: true,
      percent: 0,
      amountCents: 0,
      freeShipping: true,
    });
  });

  it("rejects a zero-value amount code, and xp_redeem (not a checkout discount)", () => {
    expect(gate({ ...base, kind: "amount", value: 0 }, 10_000)).toEqual({
      ok: false,
      reason: "unknown",
    });
    expect(gate({ ...base, kind: "xp_redeem", value: 100 }, 10_000)).toEqual({
      ok: false,
      reason: "locked",
    });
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
    expect(gate({ ...base, ends_at: past }, 10_000)).toEqual({ ok: false, reason: "expired" });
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

  it("enforces the minimum subtotal across all kinds", () => {
    expect(gate({ ...base, min_subtotal_cents: 20_000 }, 10_000)).toEqual({
      ok: false,
      reason: "locked",
    });
    expect(gate({ ...base, kind: "amount", value: 500, min_subtotal_cents: 20_000 }, 20_000).ok).toBe(
      true,
    );
  });

  it("clamps percent to 0..100 and rejects a zero-value code", () => {
    expect(gate({ ...base, value: 250 }, 10_000)).toMatchObject({ ok: true, percent: 100 });
    expect(gate({ ...base, value: 0 }, 10_000)).toEqual({ ok: false, reason: "unknown" });
  });
});

// Pure mirror of the orders totals trigger money math (percent → fixed-amount,
// capped ≥ 0; free-shipping zeroes shipping; a promo amount/free-shipping code
// suppresses the member percentage — one benefit source, no percentage stacking).
function computeTotal(o: {
  subtotal: number;
  shipping: number;
  memberPct?: number; // 5 (pro) or 10 (elite)
  rewardPct?: number;
  rewardAmount?: number;
  rewardFreeShip?: boolean;
}): { total: number; shipping: number } {
  const rewardAmount = Math.max(0, o.rewardAmount ?? 0);
  const rewardFreeShip = !!o.rewardFreeShip;
  let memberPct = o.memberPct ?? 0;
  if (rewardAmount > 0 || rewardFreeShip) memberPct = 0; // promo suppresses member
  const rewardPct = Math.max(0, o.rewardPct ?? 0);
  const effectivePct = Math.max(memberPct, rewardPct);
  let product = Math.max(0, o.subtotal - Math.round((o.subtotal * effectivePct) / 100));
  const applied = Math.min(rewardAmount, product);
  product -= applied;
  let shipping = o.shipping;
  if (memberPct === 10) shipping = 0;
  if (rewardFreeShip) shipping = 0;
  return { total: product + shipping, shipping };
}

describe("promo money math (trigger mirror)", () => {
  it("applies a percent code to the product portion, shipping untouched", () => {
    expect(computeTotal({ subtotal: 10_000, shipping: 800, rewardPct: 25 })).toEqual({
      total: 7_500 + 800,
      shipping: 800,
    });
  });

  it("applies a fixed-amount code after percent, capped so total never goes negative", () => {
    expect(computeTotal({ subtotal: 10_000, shipping: 800, rewardAmount: 3_000 })).toEqual({
      total: 7_000 + 800,
      shipping: 800,
    });
    // amount larger than the product portion is capped to it (product → 0)
    expect(computeTotal({ subtotal: 2_000, shipping: 800, rewardAmount: 5_000 })).toEqual({
      total: 0 + 800,
      shipping: 800,
    });
  });

  it("free-shipping code zeroes shipping only", () => {
    expect(computeTotal({ subtotal: 10_000, shipping: 800, rewardFreeShip: true })).toEqual({
      total: 10_000,
      shipping: 0,
    });
  });

  it("a promo amount code suppresses the member percentage AND its shipping perk (no stacking)", () => {
    // Elite alone → 9000 + free shipping. With a RM30 amount code the member
    // perk is fully suppressed: product = 10000-3000 = 7000, and elite's
    // shipping-waiver no longer applies, so shipping stays 800.
    expect(
      computeTotal({ subtotal: 10_000, shipping: 800, memberPct: 10, rewardAmount: 3_000 }),
    ).toEqual({ total: 7_800, shipping: 800 });
  });

  it("member-only orders are unchanged by the new axes", () => {
    // pro 5% on 10000 → 9500 + shipping
    expect(computeTotal({ subtotal: 10_000, shipping: 800, memberPct: 5 })).toEqual({
      total: 9_500 + 800,
      shipping: 800,
    });
    // elite 10% → 9000, shipping free
    expect(computeTotal({ subtotal: 10_000, shipping: 800, memberPct: 10 })).toEqual({
      total: 9_000,
      shipping: 0,
    });
  });
});

describe("source stays wired to the tested gating", () => {
  const orders = readFileSync(join(process.cwd(), "src/lib/orders.functions.ts"), "utf8");
  const migration = readFileSync(
    join(process.cwd(), "supabase/migrations/20260818160000_amount_freeship_promo.sql"),
    "utf8",
  );

  it("resolveRewardCode falls back to discount_codes for non-XP codes", () => {
    expect(orders).toContain("async function resolveDiscountCode");
    // Signature dropped the user-scoped `supabase` param (685397c): migration
    // 20260629152448 removed the authenticated SELECT policy on discount_codes,
    // so the resolver MUST read via service_role. The fallback passes only the
    // typed code + subtotal; the client is service_role inside the resolver.
    expect(orders).toContain("return resolveDiscountCode(rawCode, subtotalCents)");
    expect(orders).toMatch(/async function resolveDiscountCode\([\s\S]{0,600}supabaseAdmin\s*\n?\s*\.from\(\s*["']discount_codes["']\s*\)/);
  });

  it("honours all three redeemable kinds and enforces the limits", () => {
    expect(orders).toContain('.eq("status", "published")');
    expect(orders).toContain('dc.kind === "percent"');
    expect(orders).toContain('dc.kind === "amount"');
    expect(orders).toContain('dc.kind === "free_shipping"');
    expect(orders).toContain("dc.max_uses != null");
    expect(orders).toContain("min_subtotal_cents");
  });

  it("captures the new axes onto the draft order, conditionally (deploy-order safe)", () => {
    expect(orders).toContain("reward_amount_cents: rewardAmountCents");
    expect(orders).toContain("reward_free_shipping: true");
    // guarded so a pre-migration deploy never references the new columns
    expect(orders).toContain("rewardAmountCents > 0 ?");
  });

  it("increments used_count only after the order is created, guarded by max_uses", () => {
    expect(orders).toContain("if (discountCodeId)");
    expect(orders).toContain("used_count: (fresh.used_count ?? 0) + 1");
  });

  it("the migration adds the columns and the member-suppression stacking rule", () => {
    expect(migration).toContain("reward_amount_cents integer NOT NULL DEFAULT 0");
    expect(migration).toContain("reward_free_shipping boolean NOT NULL DEFAULT false");
    expect(migration).toContain("_member_pct := 0;");
    expect(migration).toContain("LEAST(_reward_amount, _product_total)");
  });

  it("the admin create-UI issues all three kinds (no longer forced to percent)", () => {
    const offers = readFileSync(join(process.cwd(), "src/lib/store-offers.functions.ts"), "utf8");
    // kind comes from the validated input, not a hardcoded literal
    expect(offers).toContain('kind: z.enum(["percent", "amount", "free_shipping"])');
    expect(offers).toContain("const kind = data.kind ?? \"percent\";");
    expect(offers).toContain('kind: kind as any');
    expect(offers).not.toContain('kind: "percent" as any');
    // free_shipping stores no numeric value
    expect(offers).toContain('kind === "free_shipping" ? 0 : data.value');
  });
});
