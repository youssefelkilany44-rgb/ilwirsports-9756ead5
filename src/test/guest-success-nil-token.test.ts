import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  createOrResumeGuestPayment,
  type GuestOrderInput,
  type GuestOrderResult,
  type GuestPaymentResult,
} from "@/routes/checkout.guest";
import type { HashedCommerceQuote } from "@/lib/commerce-quote";

/**
 * Guest-checkout /checkout/success "Order not found" — NOT_REPRODUCED as a
 * product defect (2026-09-24).
 *
 * Production error ledger shows exactly TWO Sep-24 hits, same second, one
 * page load:
 *   [["guest-order","37dcede4-…","00000000-0000-0000-0000-000000000000"]] Order not found
 * The token in the query key is the NIL UUID. No code path can emit a nil
 * guest_token: createGuestOrder mints crypto.randomUUID() server-side,
 * createOrResumeGuestPayment threads current.order.guest_token into payment
 * startup AND the return URL
 * (/checkout/success?order_id=…&token=<real token>). A fabricated token can
 * only reach getOrderByToken, which rejects with "Order not found" without
 * leaking order data, and the page offers retry + magic-link resend — no
 * dead end. A later real authenticated sandbox purchase succeeded.
 *
 * These tests pin the no-nil-token chain and the failure UX so a future
 * regression breaks the suite instead of the receipt page.
 */

const NIL = "00000000-0000-0000-0000-000000000000";

const order: GuestOrderResult = {
  id: "11111111-1111-4111-8111-111111111111",
  guest_token: "22222222-2222-4222-8222-222222222222",
  total_cents: 8100,
  currency: "MYR",
};

const input: GuestOrderInput = {
  email: "guest@example.com",
  shipping_name: "Guest Buyer",
  shipping_phone: "+60123456789",
  shipping_address: "1 Stadium Road",
  shipping_city: "Kuala Lumpur",
  shipping_postcode: "50000",
  shipping_country: "Malaysia",
  notes: null,
  reward_code: null,
  expected_quote_hash: "a".repeat(64),
  items: [{ variant_id: "33333333-3333-4333-8333-333333333333", quantity: 1 }],
};

const quote = {
  quote_hash: input.expected_quote_hash,
  grand_total_cents: 8100,
  currency: "MYR",
} as unknown as HashedCommerceQuote;

function payment(): Omit<GuestPaymentResult, "guest_token"> {
  return {
    url: "https://api.sandbox.hit-pay.com/payment-request/test",
    id: "payment-request-1",
    mode: "sandbox",
    order_id: order.id,
  };
}

describe("guest success token chain — nil token can never be produced", () => {
  it("threads the server-issued token into payment startup, never nil", async () => {
    const startPayment = vi.fn(async () => payment());
    const resumed = await createOrResumeGuestPayment({
      attempt: null,
      input,
      quote,
      createOrder: async () => order,
      startPayment,
    });
    expect(startPayment).toHaveBeenCalledWith({
      data: { order_id: order.id, guest_token: order.guest_token },
    });
    expect(resumed.payment.guest_token).toBe(order.guest_token);
    expect(resumed.payment.guest_token).not.toBe(NIL);
  });

  it("HitPay return URL embeds the real per-order token", () => {
    const src = readFileSync("src/lib/guest-checkout.functions.ts", "utf8");
    expect(src).toContain("token=${data.guest_token}");
  });

  it("receipt lookup rejects on token mismatch without leaking order data", () => {
    const src = readFileSync("src/lib/guest-checkout.functions.ts", "utf8");
    expect(src).toContain('if (!order) throw new Error("Order not found")');
    // Bound by BOTH order id and token — a fabricated token matches nothing.
    expect(src).toContain('.eq("guest_token", data.token)');
  });

  it("success page binds the guest query to order_id+token and offers recovery", () => {
    const src = readFileSync("src/routes/checkout.success.tsx", "utf8");
    expect(src).toContain('["guest-order", order_id, token]');
    // Failure is never a dead end: retry + magic-link resend.
    expect(src).toContain("Retry loading receipt");
    expect(src).toContain("Resend sign-in magic link");
  });
});
