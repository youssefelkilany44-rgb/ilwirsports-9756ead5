import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * HitPay PRE-FLIGHT CERTIFICATION guards.
 *
 * Certification contract before live keys are ever enabled:
 *   1. HMAC: forged webhooks are rejected with 401 BEFORE any state changes.
 *   2. Idempotency: duplicate deliveries short-circuit 200 and can never
 *      double-fulfill an order or double-grant stock.
 *   3. Pricing parity: computeStoreOrderTotals (JS) mirrors
 *      orders_recompute_totals (SQL) cent-for-cent.
 */

function src(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}
function sqlFile(file: string): string {
  return readFileSync(resolve(process.cwd(), "supabase/migrations", file), "utf8");
}

const WEBHOOK = "src/routes/api.public.webhooks.hitpay.ts";
const IDEMPOTENCY = "src/lib/hitpay-idempotency.server.ts";
const PRICING = "src/lib/store-pricing.ts";
const TRIGGER = "20260818160000_amount_freeship_promo.sql";
const STOCK_FN = "20260823160000_reserve_order_stock_guest_fix.sql";
const ORDER_KERNEL = "src/lib/commerce-order.server.ts";
const QUOTE_KERNEL = "src/lib/commerce-quote.server.ts";
const QUOTE_SQL = "20260906110000_commerce_quote_snapshot.sql";

/** Source with comments removed, for assertions about what the code does. */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
}

describe("CERT-1 · webhook HMAC security", () => {
  const wh = src(WEBHOOK);

  it("signature is verified with timing-safe SHA256 HMAC before ANY write", () => {
    expect(wh).toContain('createHmac("sha256", salt)');
    expect(wh).toContain("timingSafeEqual");
    // The verify call must precede the idempotency gate CALL (import at top
    // of file also matches the name, so anchor on the awaited call site).
    // The handler tries each configured salt in turn (mode's first), so the
    // single-salt call site this used to anchor on is now inside a loop. The
    // invariant is unchanged and still checked: verification resolves BEFORE
    // the dedupe gate and before any write.
    const verifyIdx = wh.indexOf("const bodyOk = verifyHmac(payload, candidate.value)");
    const dedupeIdx = wh.indexOf("await recordHitpayWebhookEvent");
    expect(verifyIdx).toBeGreaterThan(-1);
    expect(verifyIdx).toBeLessThan(dedupeIdx);
  });

  it("missing signature header → hard reject", () => {
    expect(wh).toMatch(/if \(!sig\) return false/);
  });

  it("length mismatch short-circuits before timingSafeEqual (no throw-based leak)", () => {
    expect(wh).toMatch(/sig\.length === expected\.length && timingSafeEqual/);
  });

  it("invalid signature → 401, logged with signature_valid=false, no fulfillment", () => {
    expect(wh).toMatch(/Invalid signature/, );
    const invalidBlock = wh.slice(wh.indexOf("if (!signatureVerified)"), wh.indexOf("// ---- Idempotency gate"));
    expect(invalidBlock).toContain("401");
    expect(invalidBlock).toContain("signature_valid: false");
    expect(invalidBlock).not.toContain('"payments"');
    expect(invalidBlock).not.toContain('"orders"');
  });

  it("no configured salt → fail-closed 500, never process unsigned traffic", () => {
    expect(wh).toMatch(/if \(salts\.length === 0\)[\s\S]{0,400}status: 500/);
    // ...and the handler no longer reads one specific variable, which is what
    // made a sandbox->live cutover break fulfilment silently. Statements only:
    // the handler's comment names that variable while explaining the bug.
    expect(withoutComments(wh)).not.toContain("process.env.HITPAY_SALT");
  });
});

describe("CERT-2 · idempotent payment webhooks", () => {
  const wh = src(WEBHOOK);

  it("dedupe insert happens BEFORE any downstream write; duplicates → 200 short-circuit", () => {
    const dedupeIdx = wh.indexOf("recordHitpayWebhookEvent");
    const firstWrite = Math.min(
      ...[wh.indexOf('.from("payments")'), wh.indexOf('.from("orders")')].filter(
        (i) => i > 0,
      ),
    );
    expect(dedupeIdx).toBeGreaterThan(-1);
    expect(dedupeIdx).toBeLessThan(firstWrite);
    const dupBlock = wh.slice(wh.indexOf("if (duplicate)"), wh.indexOf("// ---- Membership"));
    expect(dupBlock).toContain("duplicate ignored");
  });

  it("dedupe key is UNIQUE at the DB level (23505 latch)", () => {
    const idem = src(IDEMPOTENCY);
    expect(idem).toMatch(/UNIQUE|23505/);
  });

  it("order fulfillment is status-guarded: only pending orders flip to paid once", () => {
    const trigger = sqlFile(TRIGGER);
    // Recompute only mutates draft-state orders — a replayed webhook cannot
    // re-run totals on an already-paid order.
    expect(trigger).toMatch(
      /_status NOT IN \('pending'::order_status, 'pending_review'::order_status\) THEN RETURN NULL/,
    );
  });

  it("stock reservation is atomic and idempotent (no double-grant on retry)", () => {
    const stock = sqlFile(STOCK_FN);
    expect(stock).toContain("CREATE OR REPLACE FUNCTION public.reserve_order_stock");
    // Explicit retry guard: a second call for the same order is a no-op.
    expect(stock).toMatch(/Idempotent retry guard/);
    // Conditional decrement can't oversell: guarded by remaining-stock predicate.
    expect(stock).toMatch(/AND \(stock - reserved\) >= r\.quantity/);
    expect(stock).toMatch(/INSUFFICIENT_STOCK/);
  });

  it("guest checkout is fail-closed: order creation requires server-side reserve", () => {
    const guest = src("src/lib/guest-checkout.functions.ts");
    const member = src("src/lib/orders.functions.ts");
    const writer = src(ORDER_KERNEL);
    const quote = src(QUOTE_KERNEL);
    const quoteSql = sqlFile(QUOTE_SQL);
    expect(guest).toContain("createQuotedOrder");
    expect(member).toContain("createQuotedOrder");
    expect(writer).toContain("persistCommerceQuote");
    // a809e5c74 picks the finalize RPC by quote version; the guarantee is
    // unchanged: persistence still goes through the finalize RPC, never a raw write.
    expect(quote).toMatch(/const finalize = [^;]*"finalize_commerce_quote"/);
    expect(quote).toContain("client.rpc(finalize, { _order_id: orderId, _quote: quote })");
    expect(quoteSql).toContain("reserve_commerce_quote_stock");
  });
});

describe("CERT-3 · JS↔SQL pricing parity (cent-for-cent contract)", () => {
  const js = src(PRICING);
  const trig = sqlFile(TRIGGER);

  it("tier discounts identical: elite 10 / pro 5 / else 0", () => {
    expect(js).toMatch(/elite.*10[\s\S]*pro.*5/s);
    expect(trig).toMatch(/WHEN _tier = 'elite' AND _member_pct = 10 THEN 10/);
    expect(trig).toMatch(/WHEN _tier = 'pro' AND _member_pct = 5 THEN 5/);
    // Server-side guard: client can never assert a member rate by itself.
    expect(trig).toContain("Only the exact server-issued perk contexts");
  });

  it("fixed-amount / free-ship promo zeroes member percent in BOTH layers", () => {
    expect(js).toMatch(/rewardAmount0 > 0 \|\| rewardFreeShip \? 0 : memberDiscountPct/);
    expect(trig).toMatch(
      /IF _reward_amount > 0 OR _reward_free_ship THEN\s*_member_pct := 0;/,
    );
  });

  it("percent applies to the SAME fixed subtotal in BOTH layers", () => {
    expect(js).toMatch(/Math\.max\(0, subtotal - bundle - signup - volume\)/);
    expect(trig).toMatch(/GREATEST\(0, _subtotal - _bundle - _signup - _volume\)/);
  });

  it("effective pct is GREATEST(member, reward) in BOTH layers", () => {
    expect(js).toMatch(/Math\.max\(memberPct, rewardPct\)/);
    expect(trig).toMatch(/GREATEST\(_member_pct, _reward_pct\)/);
  });

  it("fixed reward capped at product total in BOTH layers", () => {
    expect(js).toMatch(/Math\.min\(rewardAmount0, productTotal\)/);
    expect(trig).toMatch(/LEAST\(_reward_amount, _product_total\)/);
  });

  it("shipping waived by elite tier or free-ship code in BOTH layers", () => {
    expect(js).toMatch(/memberPct === 10 \|\| rewardFreeShip/);
    expect(trig).toMatch(/IF _member_pct = 10 THEN/);
    expect(trig).toMatch(/IF _reward_free_ship THEN/);
  });

  it("total = product_total + shipping in BOTH layers", () => {
    expect(js).toMatch(/totalCents: productTotal \+ shippingCents/);
    expect(trig).toMatch(/total_cents = _product_total \+ _shipping/);
  });
});

describe("TestSprite integration readiness", () => {
  it("repo carries TestSprite agent skill config for CI verification loops", () => {
    const skill = src(".claude/skills/testsprite-verify/SKILL.md");
    expect(skill.length).toBeGreaterThan(100);
  });
});
