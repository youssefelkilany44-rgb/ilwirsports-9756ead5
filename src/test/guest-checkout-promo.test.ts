/**
 * Guest checkout could not redeem a promo code at all: `/checkout/guest` had no
 * input, and the only validator, `validateRewardCode`, sits behind
 * requireSupabaseAuth and resolves XP-level rewards against the caller's
 * `reward_unlocks` row — unusable without an account. So amount and
 * free-shipping codes were unreachable for guests. Confirmed by TestSprite and
 * by source.
 *
 * The fix reuses `resolveDiscountCode`, which takes no userId and reads only
 * admin-issued `discount_codes` through supabaseAdmin. No new discount logic.
 *
 * These are source-contract assertions. They prove the wiring and the
 * authorization boundary; they do NOT prove a code redeems end to end, which
 * needs a seeded code and a sandbox order — that is task S-C12 in spec 006.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = (p: string) => readFileSync(`src/${p}`, "utf8");

const guestFns = src("lib/guest-checkout.functions.ts");
const orderFns = src("lib/orders.functions.ts");
const quoteFns = src("lib/commerce-quote.server.ts");
const guestRoute = src("routes/checkout.guest.tsx");

/** The body of one `export const <name> = createServerFn(...)` declaration. */
function serverFnBlock(source: string, name: string): string {
  const start = source.indexOf(`export const ${name} = createServerFn`);
  if (start < 0) return "";
  const next = source.indexOf("\nexport const ", start + 1);
  return source.slice(start, next < 0 ? source.length : next);
}

describe("guest promo redemption", () => {
  it("control: the signed-in validator really is auth-gated", () => {
    // If this ever stops being true the contrast below is meaningless, and the
    // guest function's lack of a gate would no longer be a deliberate choice.
    const block = serverFnBlock(orderFns, "validateRewardCode");
    expect(block).not.toBe("");
    expect(block).toContain("requireSupabaseAuth");
  });

  it("exposes a guest validator that is not auth-gated", () => {
    const block = serverFnBlock(guestFns, "validateGuestRewardCode");
    expect(block, "validateGuestRewardCode is missing").not.toBe("");
    expect(block).not.toContain("requireSupabaseAuth");
  });

  it("the guest validator resolves admin discount codes only, never XP rewards", () => {
    const block = serverFnBlock(guestFns, "validateGuestRewardCode");
    expect(block).toContain("resolveDiscountCode");
    // resolveRewardCode is the user-scoped one; reaching it from the guest path
    // would mean querying reward_unlocks with no user.
    expect(block).not.toContain("resolveRewardCode");
    expect(block).not.toContain("reward_unlocks");
  });

  it("the shared resolver is exported and takes no user id", () => {
    expect(orderFns).toContain("export async function resolveDiscountCode(");
    const sig = orderFns.slice(
      orderFns.indexOf("export async function resolveDiscountCode("),
      orderFns.indexOf("): Promise<", orderFns.indexOf("export async function resolveDiscountCode(")),
    );
    expect(sig).toContain("rawCode: string");
    expect(sig).not.toContain("userId");
  });

  it("recomputes the subtotal server-side instead of trusting the client", () => {
    // A client-supplied subtotal would let a caller walk past a min_subtotal
    // threshold on a code by posting a larger number.
    const block = serverFnBlock(guestFns, "validateGuestRewardCode");
    expect(block).toContain("product_variants");
    expect(block).toContain("price_cents");
    expect(block).not.toMatch(/subtotal(Cents)?\s*:\s*z\./);
  });

  it("createGuestOrder accepts a code and re-resolves it rather than trusting the client", () => {
    const contract = src("lib/store/checkout-request-contract.ts");
    expect(contract.slice(contract.indexOf("export const GuestOrderSchema"))).toContain("reward_code: z.string().trim().min(2).max(40).optional().nullable()");
    const block = serverFnBlock(guestFns, "createGuestOrder");
    expect(block).toContain("parseGuestCheckoutCreation(d)");
    expect(block).toContain("createQuotedOrder");
    expect(quoteFns).toContain("resolveDiscountCode(request.reward_code");
    // The immutable quote finalization carries the resolved promotion into the order snapshot.
    expect(quoteFns).toContain("promotion = { code: result.reward.code");
    expect(quoteFns).toContain("discount_code_id: result.discountCodeId ?? null");
  });

  it("an unusable code fails the order loudly rather than silently dropping", () => {
    expect(quoteFns).toContain("if (!result.ok) throw new Error(result.message)");
  });

  it("the guest route renders a promo input and sends the code", () => {
    expect(guestRoute).toContain("validateGuestRewardCode");
    expect(guestRoute).toContain('id="guest-reward"');
    expect(guestRoute).toContain("reward_code: appliedReward?.code ?? null");
    // The error text must be announced, not just coloured.
    expect(guestRoute).toContain('role="alert"');
  });
});
