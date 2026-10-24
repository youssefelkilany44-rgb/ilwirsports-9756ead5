import { resolveCommerceQuote, persistCommerceQuote, type QuoteRequest } from "@/lib/commerce-quote.server";
import { memberStoreDiscountPercent } from "@/lib/commerce-quote";
import { resolveHitpayCurrentMode } from "@/lib/hitpay-runtime.server";

type OrderInput = QuoteRequest & {
  expected_quote_hash: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address?: string | null;
  shipping_city?: string | null;
  shipping_postcode?: string | null;
  notes?: string | null;
};

type QuoteFailure = Error & { code?: string; reason?: string };

async function recordOrderPricingRefusal(client: any, userId: string, reason: string): Promise<void> {
  try {
    const { error } = await client.from("store_audit_log").insert({
      actor: userId,
      action: "order_pricing_refused",
      entity: "order",
      entity_id: null,
      after: {
        user_id: userId,
        reason,
        source: "createQuotedOrder",
        timestamp: new Date().toISOString(),
      },
    });
    if (error) console.warn("[commerce] pricing refusal audit failed", error.message);
  } catch (error) {
    console.warn(
      "[commerce] pricing refusal audit failed",
      error instanceof Error ? error.message : String(error),
    );
  }
}

/** One writer for guest and member orders; all money comes from the server quote. */
export async function createQuotedOrder(input: OrderInput, userId: string | null, guestEmail?: string) {
  const { supabaseAdmin: client } = await import("@/integrations/supabase/client.server");
  let quote: Awaited<ReturnType<typeof resolveCommerceQuote>>;
  try {
    quote = await resolveCommerceQuote(client, input, userId);
  } catch (error) {
    const failure = error as QuoteFailure;
    if (
      userId &&
      (failure.code === "QUOTE_MEMBERSHIP_UNAVAILABLE" ||
        failure.message === "QUOTE_MEMBERSHIP_UNAVAILABLE")
    ) {
      await recordOrderPricingRefusal(
        client,
        userId,
        failure.reason ?? "Membership status could not be verified",
      );
    }
    throw error;
  }
  if (quote.quote_hash !== input.expected_quote_hash) throw new Error("Your price changed. Refresh your order summary before continuing.");
  const physical = quote.shipping_region !== null;
  if (physical && (!input.shipping_address?.trim() || !input.shipping_city?.trim() || !input.shipping_postcode?.trim())) {
    throw new Error("Shipping address, city and postcode are required for physical items.");
  }
  // Postcode↔region consistency: the region (and rate) derives from a
  // client-declared country with no address book to validate against. A
  // mismatched postcode means the parcel may not deliver AND the rate may
  // be wrong — refuse with a message that protects both sides, instead of
  // silently charging the cheaper lane on an undeliverable address.
  if (physical && quote.shipping_region) {
    const digits = (input.shipping_postcode ?? "").replace(/\D/g, "");
    const region = quote.shipping_region;
    const ok =
      (region === "MY" && /^\d{5}$/.test(digits)) ||
      (region === "SG" && /^\d{6}$/.test(digits)) ||
      (region !== "MY" && region !== "SG");
    if (!ok) {
      throw new Error(
        "Your postcode does not match the selected country. Check both — the parcel cannot deliver otherwise.",
      );
    }
  }
  if (!userId && !guestEmail) throw new Error("An email address is required.");
  const { data: variants, error: variantError } = await client.from("product_variants")
    .select("id, size, color, products:product_id(title), product_packages:package_id(code, title, included_items, campaign_eligible)")
    .in("id", [...new Set(quote.lines.map((line) => line.variant_id))]);
  if (variantError || variants?.length !== new Set(quote.lines.map((line) => line.variant_id)).size) {
    throw new Error("Order items could not be confirmed.");
  }
  const byId = new Map((variants as any[]).map((variant) => [variant.id, variant]));
  const guestToken = userId ? null : crypto.randomUUID();
  // The environment this order is created in (C2-05). Read once, so the stamp and the analytics agree.
  const { mode: orderPaymentMode } = await resolveHitpayCurrentMode();
  const { data: order, error: orderError } = await client.from("orders").insert({
    user_id: userId, status: "pending", currency: quote.currency, payment_mode: orderPaymentMode,
    shipping_name: input.shipping_name, shipping_phone: input.shipping_phone,
    shipping_address: physical ? input.shipping_address : null,
    shipping_city: physical ? input.shipping_city : null,
    shipping_postcode: physical ? input.shipping_postcode : null,
    shipping_country: quote.shipping_region ?? "MY", notes: input.notes ?? null,
    guest_email: guestEmail ?? null, guest_token: guestToken,
    guest_expires_at: guestToken ? new Date(Date.now() + 30 * 86400000).toISOString() : null,
    member_tier_snapshot: quote.membership_snapshot.tier,
    // The rate the quote charged, so the order's own record and the totals
    // trigger agree with the money. Without it the column stayed 0 and any
    // item change recomputed the member discount as zero.
    member_discount_pct: memberStoreDiscountPercent(quote.membership_snapshot.tier),
    gwp_offer_id: quote.lines.find((line) => line.gift_offer_id)?.gift_offer_id ?? null,
  } as any).select("id").single();
  if (orderError || !order) throw new Error("Your order could not be created. Please try again.");
  try {
    const { error: itemError } = await client.from("order_items").insert(quote.lines.map((line) => {
      const variant = byId.get(line.variant_id)!;
      return {
        order_id: order.id, variant_id: line.variant_id, quantity: line.quantity,
        line_key: line.line_key ?? "",
        customer_input_snapshot: line.customization ?? null,
        unit_price_cents: line.unit_price_cents,
        product_title: `${line.gift_offer_id ? "Free gift: " : ""}${variant.products?.title ?? ""}`,
        variant_label: [variant.product_packages?.title, variant.size, variant.color].filter(Boolean).join(" / ") || null,
        package_snapshot: variant.product_packages ?? null,
      };
    }) as any);
    if (itemError) throw new Error("Order items could not be saved.");
    // Stock, promo, welcome claim and snapshot commit together or all roll back.
    await persistCommerceQuote(client, order.id, quote);
  } catch (error) {
    const { error: cleanupError } = await client.from("orders").update({ status: "failed" })
      .eq("id", order.id).eq("status", "pending");
    if (cleanupError) console.error("[commerce] Order cleanup requires reconciliation", order.id);
    throw error;
  }
  const { data: saved, error: readError } = await client.from("orders").select("*").eq("id", order.id).single();
  if (readError || !saved || (saved as any).commerce_quote?.quote_hash !== quote.quote_hash) {
    throw new Error("Your order was saved, but its confirmation could not be loaded. Check your orders before retrying.");
  }
  try {
    const { recordStoreEvent } = await import("@/lib/store-events.server");
    await recordStoreEvent({ event: "checkout_start", order_id: order.id, user_id: userId,
      amount_cents: quote.grand_total_cents, currency: quote.currency,
      mode: orderPaymentMode === "sandbox" ? "preview" : "live", event_id: order.id });
  } catch {
    console.warn("[commerce] Checkout analytics requires retry", order.id);
  }
  return saved as typeof saved & { commerce_quote: typeof quote; guest_token: string | null };
}
