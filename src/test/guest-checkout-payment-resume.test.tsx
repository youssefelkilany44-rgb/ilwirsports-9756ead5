import {createOrResumeGuestOrder} from "@/lib/store/guest-checkout-attempt";
import { describe, expect, it, vi } from "vitest";
import {
  createOrResumeGuestPayment,
  type GuestOrderAttempt,
  type GuestOrderInput,
  type GuestOrderResult,
  type GuestPaymentResult,
} from "@/routes/checkout.guest";
import type { HashedCommerceQuote } from "@/lib/commerce-quote";

const order: GuestOrderResult = {
  id: "11111111-1111-4111-8111-111111111111",
  guest_token: "22222222-2222-4222-8222-222222222222",
  total_cents: 7900,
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
  grand_total_cents: 7900,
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

describe("guest checkout payment resume", () => {
  it("saves the order for payment selection and later starts HitPay without creating a duplicate",async()=>{
    const createOrder=vi.fn(async()=>order),startPayment=vi.fn(async()=>payment());
    const saved=await createOrResumeGuestOrder({attempt:null,input,quote,createOrder});
    expect(startPayment).not.toHaveBeenCalled();
    expect(saved.order).toEqual(order);
    await createOrResumeGuestPayment({attempt:saved,input,quote,createOrder,startPayment,previousMode:"sandbox"});
    expect(createOrder).toHaveBeenCalledTimes(1);
    expect(startPayment).toHaveBeenCalledTimes(1);
  });
  it("freezes the exact printed kit through a failed payment startup and retry", async () => {
    const personalized: GuestOrderInput = { ...input, items: [{ ...input.items[0],
      customization: { config_revision: "44444444-4444-4444-4444-444444444444",
        values: { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" } },
    }] };
    const createOrder = vi.fn(async () => order);
    const startPayment = vi.fn().mockRejectedValueOnce(new Error("provider unavailable"))
      .mockResolvedValueOnce(payment());
    let attempt: GuestOrderAttempt | null = null;
    await expect(createOrResumeGuestPayment({
      attempt, input: personalized, quote, createOrder, startPayment,
      onOrderCreated: (saved) => { attempt = saved; },
    })).rejects.toThrow("provider unavailable");
    personalized.items[0].customization!.values.player_number = "08";
    const resumed = await createOrResumeGuestPayment({
      attempt, input: personalized, quote, createOrder, startPayment,
    });
    expect(resumed.attempt.input.items[0].customization?.values.player_number).toBe("07");
    expect(createOrder).toHaveBeenCalledTimes(1);
    expect(startPayment).toHaveBeenCalledTimes(2);
  });

  it("retries payment startup without creating a second order", async () => {
    const createOrder = vi.fn(async () => order);
    const startPayment = vi
      .fn()
      .mockRejectedValueOnce(new Error("provider unavailable"))
      .mockResolvedValueOnce(payment());
    let attempt: GuestOrderAttempt | null = null;
    const captured: GuestOrderAttempt[] = [];

    await expect(
      createOrResumeGuestPayment({
        attempt,
        input,
        quote,
        createOrder,
        startPayment,
        onOrderCreated: (created) => {
          attempt = created;
          captured.push(created);
        },
      }),
    ).rejects.toThrow("provider unavailable");

    expect(createOrder).toHaveBeenCalledTimes(1);
    expect(captured[0]?.order.id).toBe(order.id);

    const resumed = await createOrResumeGuestPayment({
      attempt,
      input,
      quote,
      createOrder,
      startPayment,
    });

    expect(createOrder).toHaveBeenCalledTimes(1);
    expect(startPayment).toHaveBeenNthCalledWith(2, {
      data: { order_id: order.id, guest_token: order.guest_token },
    });
    expect(resumed.payment.guest_token).toBe(order.guest_token);
  });

  it("reopens the same order after the payment embed closes", async () => {
    const createOrder = vi.fn(async () => order);
    const startPayment = vi.fn(async () => payment());

    const first = await createOrResumeGuestPayment({
      attempt: null,
      input,
      quote,
      createOrder,
      startPayment,
    });
    const reopened = await createOrResumeGuestPayment({
      attempt: first.attempt,
      input,
      quote,
      createOrder,
      startPayment,
    });

    expect(createOrder).toHaveBeenCalledTimes(1);
    expect(reopened.payment.order_id).toBe(first.payment.order_id);
    expect(reopened.payment.guest_token).toBe(first.payment.guest_token);
  });

  it("keeps the original quote and contact inputs when callers change them", async () => {
    const createOrder = vi.fn(async () => order);
    const startPayment = vi.fn(async () => payment());
    const first = await createOrResumeGuestPayment({
      attempt: null,
      input,
      quote,
      createOrder,
      startPayment,
    });
    const changedInput = { ...input, email: "different@example.com", expected_quote_hash: "b".repeat(64) };
    const changedQuote = { ...quote, quote_hash: changedInput.expected_quote_hash, grand_total_cents: 1 } as HashedCommerceQuote;

    const resumed = await createOrResumeGuestPayment({
      attempt: first.attempt,
      input: changedInput,
      quote: changedQuote,
      createOrder,
      startPayment,
    });

    expect(createOrder).toHaveBeenCalledTimes(1);
    expect(resumed.attempt.input).toEqual(input);
    expect(resumed.attempt.quote).toMatchObject({
      quote_hash: input.expected_quote_hash,
      grand_total_cents: quote.grand_total_cents,
      currency: quote.currency,
    });
    expect(resumed.attempt.quote.quote_hash).not.toBe(changedQuote.quote_hash);
    expect(resumed.payment.order_id).toBe(order.id);
  });
});
