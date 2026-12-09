// LES guest HitPay online checkout server function. All money math happens in
// the shared commerce engine (service_role); the client never sets prices.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const HitpayCheckoutSchema = z.object({
  guest_email: z.string().email().max(200),
  request_id: z.string().uuid(),
  shipping_name: z.string().min(1).max(120),
  shipping_phone: z.string().min(4).max(40),
  shipping_address: z.string().max(300).default(""),
  shipping_city: z.string().max(120).default(""),
  shipping_postcode: z.string().max(20).default(""),
  shipping_country: z.string().max(8).default("MY"),
  delivery_method: z.enum(["delivery", "pickup"]).default("delivery"),
  notes: z.string().max(500).default(""),
  lines: z
    .array(
      z.object({
        variant_id: z.string().uuid(),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1)
    .max(50),
});

export const createLesHitpayCheckout = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => HitpayCheckoutSchema.parse(input))
  .handler(async ({ data }) => {
    const email = data.guest_email.trim().toLowerCase();
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`les_hitpay:${email}`, { limit: 10, windowMs: 60_000 });
    if (!rl.ok) throw new Error("Too many attempts. Please try again in a minute.");

    const [{ supabaseAdmin }, { resolveCommerceQuote }, { createQuotedOrder }, { bindCheckoutCreation }, { assertOrderRailAllowed }, { startQuotedStorePayment }] =
      await Promise.all([
        import("@/integrations/supabase/client.server"),
        import("@/lib/commerce-quote.server"),
        import("@/lib/commerce-order.server"),
        import("@/lib/store/checkout-creation-binding.server"),
        import("@/lib/payment-rails.server"),
        import("@/lib/commerce-payment.server"),
      ]);

    const items = data.lines.map((l) => ({ variant_id: l.variant_id, quantity: l.quantity }));
    const quote = await resolveCommerceQuote(
      supabaseAdmin,
      {
        items,
        shipping_country: data.shipping_country,
      },
      null,
    );

    const isPickup = data.delivery_method === "pickup";
    const digestBuf = await globalThis.crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${data.request_id}:${email}`),
    );
    const creationSecret = Array.from(new Uint8Array(digestBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const orderInput = {
      items,
      expected_quote_hash: quote.quote_hash,
      creation_request_id: data.request_id,
      creation_secret: creationSecret,
      shipping_name: data.shipping_name,
      shipping_phone: data.shipping_phone,
      shipping_address: isPickup ? "Self-Pickup: Nilai 3 Showroom" : data.shipping_address,
      shipping_city: isPickup ? "Nilai" : data.shipping_city,
      shipping_postcode: isPickup ? "71800" : data.shipping_postcode,
      shipping_country: data.shipping_country,
      notes: isPickup ? `[PICKUP] ${data.notes}`.trim() : data.notes || undefined,
    };

    const binding = bindCheckoutCreation(orderInput, null, orderInput);
    const order = await createQuotedOrder(orderInput, null, email, binding, orderInput, null);
    await assertOrderRailAllowed(String(order.id), "hitpay");

    const origin = (process.env.PUBLIC_APP_ORIGIN ?? "https://ilwirsports.app").replace(/\/$/, "");
    const guestToken = String(order.guest_token ?? "");
    const redirectUrl = `${origin}/littleegyptshop/orders?order_id=${order.id}&token=${guestToken}`;
    const payment = await startQuotedStorePayment(
      { ...order, store_slug: "littleegyptshop" } as any,
      email,
      redirectUrl,
    );

    return {
      order_id: order.id,
      order_ref: String(order.id).slice(0, 8).toUpperCase(),
      guest_token: guestToken,
      url: payment.url,
    };
  });
