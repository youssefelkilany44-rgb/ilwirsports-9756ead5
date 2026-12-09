import {hasCheckoutPaymentBinding,type CheckoutPaymentBinding} from "@/lib/store/checkout-payment-binding";
import { COMMERCE_QUOTE_VERSION, PERSONALIZED_COMMERCE_QUOTE_VERSION, hashCommerceQuote, type HashedCommerceQuote } from "@/lib/commerce-quote";
import { hitpayPaymentRequestsUrl } from "@/lib/hitpay-mode";
import { resolveHitpayRuntime } from "@/lib/hitpay-runtime.server";
import {
  INT4_SAFE_MONEY_MAX_CENTS,
  formatHitpayPaymentAmount,
  getHitpayMinAmountCents,
} from "@/lib/store-currencies";

export async function requirePayableQuote(order: any, now = Date.now()): Promise<HashedCommerceQuote> {
  const quote = order.commerce_quote as HashedCommerceQuote | undefined;
  if (order.status !== "pending" || !order.reservation_expires_at ||
      !Number.isFinite(Date.parse(order.reservation_expires_at)) || Date.parse(order.reservation_expires_at) <= now ||
      order.reservation_released || (order.guest_expires_at &&
        (!Number.isFinite(Date.parse(order.guest_expires_at)) || Date.parse(order.guest_expires_at) <= now))) {
    throw new Error("This order can no longer be paid. Review your order before continuing.");
  }
  if (!quote || ![COMMERCE_QUOTE_VERSION, PERSONALIZED_COMMERCE_QUOTE_VERSION].includes(quote.quote_version) ||
      !/^[a-f0-9]{64}$/.test(quote.quote_hash)) {
    throw new Error("This order needs a current price confirmation before payment.");
  }
  const { quote_hash, ...contents } = quote;
  const verified = await hashCommerceQuote(contents);
  if (verified.quote_hash !== quote_hash || order.total_cents !== quote.grand_total_cents || order.currency !== quote.currency ||
      !Number.isSafeInteger(quote.grand_total_cents) || quote.grand_total_cents <= 0) {
    throw new Error("The saved order price could not be verified. Payment has not started.");
  }
  return quote;
}

/**
 * HitPay `expiry_date` is "YYYY-MM-DD HH:mm:ss" in SGT (UTC+8, no DST). The
 * hosted page must never outlive the stock reservation, or a customer can pay
 * for an order the sweeper has already abandoned.
 */
export function hitpayExpiryDate(reservationExpiresAt: string): string {
  const sgt = new Date(Math.floor(Date.parse(reservationExpiresAt) / 1000) * 1000 + 8 * 3600_000);
  return sgt.toISOString().slice(0, 19).replace("T", " ");
}

/** The caller verifies ownership/token before entering this shared Store path. */
export async function startQuotedStorePayment(order: any, email: string, redirectUrl: string,binding:CheckoutPaymentBinding={}) {
  const quote = await requirePayableQuote(order);
  if (!email.trim()) throw new Error("Email required to start payment");
  const { assertOrderRailAllowed } = await import("@/lib/payment-rails.server");
  await assertOrderRailAllowed(String(order.id), "hitpay");
  const { mode, apiKey } = await resolveHitpayRuntime();
  if(order.payment_mode!==mode||(hasCheckoutPaymentBinding(binding)&&binding.expected_mode!==mode))throw Error("PAYMENT_MODE_CHANGED");
  const { supabaseAdmin: client } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (client.rpc as any)(hasCheckoutPaymentBinding(binding)?"begin_store_payment_attempt_v2":"begin_store_payment_attempt", hasCheckoutPaymentBinding(binding)?{p_order_id:order.id,p_mode:mode,p_quote_hash:quote.quote_hash,p_revision:binding.payment_revision}:{_order_id:order.id,_mode:mode,_quote_hash:quote.quote_hash});
  if (error || !data || typeof data.claimed!=="boolean" || data.order_id!==order.id ||
      data.mode!==mode || data.quote_hash!==quote.quote_hash ||
      (data.state!=="creating"&&data.state!=="ready") ||
      typeof data.attempt_token!=="string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.attempt_token) ||
      (data.claimed&&(data.state!=="creating"||data.payment_id!==null||data.provider_ref!==null||data.url!==null))) {
    throw new Error("Payment could not be prepared. No new payment page was opened.");
  }
  const result = (id: string, url: string) => ({ url, id, payment_request_id: id, order_id: order.id as string, mode });
  const recheck = async () => {
    const { data: current, error: currentError } = await client.from("orders").select("*").eq("id", order.id).single();
    if (currentError || !current) throw new Error("Payment was prepared, but the order could not be rechecked. Please check this order before retrying.");
    const confirmed=await requirePayableQuote(current);
    if(current.id!==order.id||current.user_id!==order.user_id||current.payment_mode!==mode||
      confirmed.quote_hash!==quote.quote_hash||(order.user_id==null&&current.guest_token!==order.guest_token)) {
      throw new Error("The order or saved payment identity changed. Check Orders before continuing.");
    }
  };
  if (!data.claimed) {
    if (data.state === "ready" && data.payment_id && data.provider_ref && data.url) {
      await recheck();
      return result(data.provider_ref, data.url);
    }
    throw new Error("Your payment is already being prepared or needs reconciliation. Please check this order before retrying.");
  }
  // Never retry an uncertain provider response automatically: a request may already exist.
  const minAmountCents = getHitpayMinAmountCents(quote.currency);
  if (quote.grand_total_cents < minAmountCents) {
    throw new Error(`Order total is below the HitPay minimum for ${quote.currency}.`);
  }
  if (quote.grand_total_cents > INT4_SAFE_MONEY_MAX_CENTS) {
    throw new Error(`Order total exceeds the single-transaction limit for ${quote.currency}. Please switch to USD or MYR.`);
  }
  // Human-readable purpose for the HitPay dashboard and merchant notifications
  // (optional, max 255 chars). reference_number stays the order UUID: webhook
  // reconciliation looks the order up by it. Product names are best-effort —
  // a catalog read failure must never block a payment, so fall back to the
  // order number alone.
  const isLesOrder = order.store_slug === "littleegyptshop";
  let purpose = `${isLesOrder ? "Little Egypt Shop" : "ILWIR"} order #${String(order.id).slice(0, 8).toUpperCase()}`;
  try {
    const productIds = [...new Set(
      (quote.lines ?? []).map((line) => line?.product_id).filter((id): id is string => typeof id === "string" && id.length > 0),
    )].slice(0, 10);
    if (productIds.length > 0) {
      const { data: productRows } = await client.from("products").select("id, title").in("id", productIds);
      const names = (productRows ?? [])
        .map((row: { title?: unknown }) => String(row?.title ?? "").trim())
        .filter((title: string) => title.length > 0);
      if (names.length > 0) purpose += `, ${names.join(", ")}`;
    }
  } catch { /* best-effort label only */ }
  purpose = purpose.slice(0, 255);
  let response: Response;
  try {
    // T190: no `webhook` parameter on the create call. HitPay deprecated it —
    // delivery is configured only in the dashboard under Developers → Webhook
    // Endpoints. The URL on that line used to read like the thing that delivers
    // the event; nothing in this request does.
    response = await fetch(hitpayPaymentRequestsUrl(mode), {
      method: "POST", signal: AbortSignal.timeout(30000),
      headers: { "Content-Type": "application/x-www-form-urlencoded", "X-BUSINESS-API-KEY": apiKey, "X-Requested-With": "XMLHttpRequest" },
      body: new URLSearchParams({
        amount: formatHitpayPaymentAmount(quote.grand_total_cents, quote.currency), currency: quote.currency,
        reference_number: order.id, redirect_url: redirectUrl,
        name: order.shipping_name || (isLesOrder ? "Little Egypt Shop Customer" : "ILWIR Order"),
        email: email.trim().toLowerCase(), phone: order.shipping_phone || "",
        purpose,
        expiry_date: hitpayExpiryDate(order.reservation_expires_at),
      }),
    });
  } catch {
    throw new Error("The payment provider response is uncertain. This order has been held for reconciliation; do not start another payment.");
  }
  const provider = await response.json().catch(() => null);
  if (!response.ok || !provider?.id || !provider?.url) {
    // R162: On deterministic HitPay 4xx (400/401/403/404/422), HitPay did not create
    // a payment request. Release the 'creating' lock so the buyer can retry or switch
    // to DuitNow/WhatsApp immediately instead of being deadlocked.
    if ([400, 401, 403, 404, 422].includes(response.status)) {
      try {
        await (client.rpc as any)("release_store_payment_attempt_on_4xx_v1", {
          _order_id: order.id,
          _mode: mode,
          _attempt_token: data.attempt_token,
        });
      } catch (releaseErr) {
        console.warn("[store-payment] 4xx attempt release failed", { orderId: order.id, error: releaseErr instanceof Error ? releaseErr.message : String(releaseErr) });
      }
      throw new Error("Payment provider rejected this request. You were not charged — please retry or choose another payment method.");
    }
    throw new Error("Payment could not be confirmed with the provider. This order needs reconciliation before retrying.");
  }
  const { error: completeError, data: completed } = await (client.rpc as any)("complete_store_payment_attempt", {
    _order_id: order.id, _mode: mode, _attempt_token: data.attempt_token,
    _provider_ref: provider.id, _url: provider.url,
  });
  if (completeError || !completed) throw new Error("Your payment request needs reconciliation before it can be opened. No payment confirmation has been recorded.");
  await recheck();
  return result(provider.id, provider.url);
}
