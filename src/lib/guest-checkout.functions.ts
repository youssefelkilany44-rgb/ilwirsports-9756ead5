/**
 * Public (no-auth) guest checkout server functions.
 *
 * Flow:
 *  1. `createGuestOrder` — a logged-out visitor submits email + shipping +
 *     line items. Server validates variants, computes totals, and inserts a
 *     row into `orders` with `user_id = NULL`, `guest_email`, and a random
 *     `guest_token`. Returns { id, guest_token }.
 *  2. `startHitpayGuestCheckout` — creates the HitPay payment request for a
 *     guest order (verified by order_id + guest_token).
 *  3. `getOrderByToken` — the /checkout/success page reads the order + items
 *     for the receipt without requiring a session.
 *
 * The HitPay webhook (see `api.public.webhooks.hitpay.ts`) is what actually
 * turns the guest into an account (stealth create-or-link on `paid`).
 * A guest NEVER gets an authenticated session just by typing an email.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import {GuestCheckoutLineSchema,parseGuestCheckoutCreation,parseGuestCheckoutReplay,parseGuestCheckoutPayment,type GuestCheckoutCreationRequest} from "@/lib/store/checkout-request-contract";
export type {GuestCheckoutCreationRequest} from "@/lib/store/checkout-request-contract";

const CANONICAL_APP_ORIGIN = "https://ilwirsports.app";
function resolveAppOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  const ok = (o?: string | null) => {
    if (!o) return false;
    try {
      const h = new URL(o).hostname;
      if (h.startsWith("id-preview--")) return false;
      if (h === "localhost" || h === "127.0.0.1") return false;
      return true;
    } catch {
      return false;
    }
  };
  if (ok(configured)) return configured!.replace(/\/$/, "");
  try {
    const u = getRequest()?.url;
    const reqOrigin = u ? new URL(u).origin : null;
    if (ok(reqOrigin)) return reqOrigin!;
  } catch {
    /* ignore */
  }
  return CANONICAL_APP_ORIGIN;
}

const GuestRewardSchema = z.object({
  code: z.string().trim().min(2).max(40),
  items: z.array(GuestCheckoutLineSchema).min(1).max(20),
  currency: z.string().trim().max(10).optional().default("MYR"),
});

/**
 * Guest-side promo validation.
 *
 * The signed-in checkout calls `validateRewardCode`, which is behind
 * requireSupabaseAuth and resolves XP-level rewards against the caller's
 * `reward_unlocks` row. A guest has no user, so that function is unusable here —
 * which is why the guest checkout shipped with no promo input at all and
 * amount/free-shipping codes could not be redeemed without an account.
 *
 * This resolves ONLY admin-issued `discount_codes` via the shared
 * `resolveDiscountCode`, which takes no userId and already re-checks
 * status/window/usage/min-subtotal server-side. No new discount logic is
 * introduced here, and XP-level rewards stay account-only by construction.
 *
 * The subtotal is recomputed from the submitted lines rather than trusted from
 * the client, so a min-subtotal threshold cannot be bypassed by posting a
 * larger number.
 */
export const validateGuestRewardCode = createServerFn({ method: "POST" })
  .inputValidator((d: z.infer<typeof GuestRewardSchema>) => GuestRewardSchema.parse(d))
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`guest-reward:${data.code}`, { limit: 10, windowMs: 60_000 });
    if (!rl.ok) throw new Error("Too many reward code attempts. Please wait and try again.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveDiscountCode } = await import("@/lib/orders.functions");

    const variantIds = Array.from(new Set(data.items.map((i) => i.variant_id)));
    const { data: variants } = await supabaseAdmin
      .from("product_variants")
      .select(
        "id, price_cents, products:product_id(price_cents, is_active, status, archived_at, draft_of, publish_at)",
      )
      .in("id", variantIds);
    // Only a product a shopper can already see counts toward the subtotal. This
    // check runs without sign-in, so pricing an unreleased item here let anyone
    // probe its price through the minimum-spend answer.
    const isLive = (p: any) =>
      !!p &&
      p.is_active === true &&
      p.status === "published" &&
      !p.archived_at &&
      !p.draft_of &&
      (!p.publish_at || Date.parse(p.publish_at) <= Date.now());
    const priceById = new Map(
      (variants ?? [])
        .filter((v: any) => isLive(v.products))
        .map((v: any) => [v.id, v.price_cents ?? v.products?.price_cents ?? 0]),
    );
    const subtotal = data.items.reduce(
      (sum, line) => sum + (priceById.get(line.variant_id) ?? 0) * line.quantity,
      0,
    );

    const res = await resolveDiscountCode(data.code, subtotal, data.currency);
    if (res.ok) {
      return {
        valid: true as const,
        code: res.reward.code,
        percent: res.reward.percent,
        amountCents: res.reward.amountCents ?? 0,
        freeShipping: res.reward.freeShipping ?? false,
        label: res.reward.label,
      };
    }
    return {
      valid: false as const,
      reason: res.reason,
      message: res.message,
      code: data.code.trim().toUpperCase(),
    };
  });

export const createGuestOrder = createServerFn({ method: "POST" })
  .inputValidator((d: GuestCheckoutCreationRequest) => parseGuestCheckoutCreation(d))
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`guest-create:${data.email}`, { limit: 5, windowMs: 300_000 });
    if (!rl.ok) throw new Error("Too many orders from this address. Please wait and try again.");

    const { createQuotedOrder } = await import("@/lib/commerce-order.server");
    const {bindCheckoutCreation}=await import("@/lib/store/checkout-creation-binding.server");
    const order=await createQuotedOrder(data,null,data.email,bindCheckoutCreation(data,null,data),data,null);
    return {
      id: order.id, guest_token: order.guest_token!, creation_request_id:order.creation_request_id,
      total_cents: order.commerce_quote.grand_total_cents,
      currency: order.commerce_quote.currency,
    };
  });

const GuestCreationRecoverySchema=z.object({creation_request_id:z.string().uuid(),creation_secret:z.string().regex(/^[a-f0-9]{64}$/),expected_quote_hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export const recoverGuestCheckoutCreation=createServerFn({method:"POST"})
 .inputValidator((d:z.infer<typeof GuestCreationRecoverySchema>)=>GuestCreationRecoverySchema.parse(d))
 .handler(async({data})=>{
   const {checkRateLimit}=await import("@/lib/rate-limit.server");
   const {bindCheckoutRecovery}=await import("@/lib/store/checkout-creation-binding.server");
   const {readCheckoutCreation}=await import("@/lib/commerce-order.server");
   // Stable isolate-wide fence before allocating a per-proof limiter entry.
   // The per-proof key is a server-side digest, never the raw capability.
   if(!checkRateLimit("guest-creation-recovery:all",{limit:120,windowMs:60000}).ok)
     return {state:"unavailable" as const,request_id:data.creation_request_id};
   try{
     const binding=bindCheckoutRecovery(data,null,data.expected_quote_hash);
     if(!checkRateLimit("guest-creation-recovery:proof:"+binding.p_secret_hash,{limit:10,windowMs:60000}).ok)
       return {state:"unavailable" as const,request_id:data.creation_request_id};
     return await readCheckoutCreation(binding);
   }
   catch{return {state:"unavailable" as const,request_id:data.creation_request_id};}
 });

export const getGuestCheckoutRecoveryJourney=createServerFn({method:"POST"})
 .inputValidator((d:z.infer<typeof GuestCreationRecoverySchema>)=>GuestCreationRecoverySchema.parse(d))
 .handler(async({data})=>{
  const unavailable={receipt:{state:"unavailable" as const,request_id:data.creation_request_id},disposition:"recorded" as const,original_request:null};
  const {checkRateLimit}=await import("@/lib/rate-limit.server");
  const {bindCheckoutRecovery}=await import("@/lib/store/checkout-creation-binding.server");
  const {readCheckoutJourney}=await import("@/lib/commerce-order.server");
  if(!checkRateLimit("guest-creation-recovery:all",{limit:120,windowMs:60000}).ok)return unavailable;
  try{
   const binding=bindCheckoutRecovery(data,null,data.expected_quote_hash);
   if(!checkRateLimit("guest-creation-recovery:proof:"+binding.p_secret_hash,{limit:10,windowMs:60000}).ok)return unavailable;
   return await readCheckoutJourney(binding,data.creation_secret);
  }catch{return unavailable;}
 });

export const replayGuestCheckoutCreation=createServerFn({method:"POST"})
 .inputValidator((d:{order_id:string;checkout_request:GuestCheckoutCreationRequest})=>
   parseGuestCheckoutReplay(d))
 .handler(async({data})=>{
   const {checkRateLimit}=await import("@/lib/rate-limit.server");
   const {bindCheckoutCreation}=await import("@/lib/store/checkout-creation-binding.server");
   if(!checkRateLimit("guest-exact-replay:all",{limit:120,windowMs:60000}).ok)throw Error("Checkout recovery unavailable");
   const binding=bindCheckoutCreation(data.checkout_request,null,data.checkout_request);
   if(!checkRateLimit("guest-exact-replay:"+binding.p_secret_hash,{limit:10,windowMs:60000}).ok)throw Error("Checkout recovery unavailable");
   const {replayExistingCheckout}=await import("@/lib/commerce-order.server");
   const order=await replayExistingCheckout({actor:null,orderId:data.order_id,request:data.checkout_request});
   return {id:order.id,creation_request_id:order.creation_request_id,guest_token:order.guest_token!,
     total_cents:order.total_cents,currency:order.currency,status:order.status,commerce_quote:order.commerce_quote,payment_mode:order.payment_mode};
 });

export const startHitpayGuestCheckout = createServerFn({ method: "POST" })
  .inputValidator((d: {order_id:string;guest_token:string;checkout_request:GuestCheckoutCreationRequest}) =>
    parseGuestCheckoutPayment(d),
  )
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`guest-pay:${data.order_id}`, { limit: 5, windowMs: 120_000 });
    if (!rl.ok) throw new Error("Too many payment attempts. Please wait and try again.");

    const {authorizeCheckoutPaymentReplay}=await import("@/lib/commerce-order.server");
    const order=await authorizeCheckoutPaymentReplay({actor:null,orderId:data.order_id,guestToken:data.guest_token,request:data.checkout_request});
    const { assertOrderRailAllowed } = await import("@/lib/payment-rails.server");
    await assertOrderRailAllowed(String(order.id), "hitpay");
    const { startQuotedStorePayment } = await import("@/lib/commerce-payment.server");
    const origin = resolveAppOrigin();
    return startQuotedStorePayment(order, (order as any).guest_email ?? "",
      `${origin}/checkout/success?order_id=${order.id}&token=${data.guest_token}`,data);
  });

export const attachOrderAttribution = createServerFn({ method: "POST" })
  .inputValidator((d: { order_id: string; guest_token?: string | null; attribution: Record<string, unknown> }) =>
    z
      .object({
        order_id: z.string().uuid(),
        guest_token: z.string().uuid().nullable().optional(),
        attribution: z.record(z.string(), z.unknown()),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const [{ sanitizeCommerceAttribution }, { supabaseAdmin }, { getRequest }] = await Promise.all([
      import("@/lib/commerce-attribution"),
      import("@/integrations/supabase/client.server"),
      import("@tanstack/react-start/server"),
    ]);
    const clean = sanitizeCommerceAttribution(data.attribution);
    if (!clean) return { ok: false as const };
    const { data: ord } = await (supabaseAdmin as any)
      .from("orders")
      .select("id, user_id, guest_token, attribution")
      .eq("id", data.order_id)
      .maybeSingle();
    if (!ord || ord.attribution) return { ok: false as const };

    let allowed = Boolean(data.guest_token && ord.guest_token === data.guest_token);
    if (!allowed && ord.user_id) {
      try {
        const authHeader = getRequest()?.headers?.get("authorization") ?? "";
        const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
        if (bearer) {
          const { data: u } = await supabaseAdmin.auth.getUser(bearer);
          if (u?.user?.id && u.user.id === ord.user_id) allowed = true;
        }
      } catch {
        allowed = false;
      }
    }
    if (!allowed) return { ok: false as const };
    await (supabaseAdmin as any)
      .from("orders")
      .update({ attribution: clean })
      .eq("id", data.order_id)
      .is("attribution", null);
    return { ok: true as const };
  });

/** Public receipt read — the guest confirmation page uses this. */
export const getOrderByToken = createServerFn({ method: "GET" })
  .inputValidator((d: { order_id: string; token: string }) =>
    z.object({ order_id: z.string().uuid(), token: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`guest-read:${data.order_id}`, { limit: 20, windowMs: 60_000 });
    if (!rl.ok) throw new Error("Too many requests. Please wait and try again.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order, error } = await supabaseAdmin
      .from("orders")
      .select(
        // payment_mode ships in migration 20260828120000 (applied): a sandbox
        // order must be able to say so on the receipt the customer reads.
        "id, user_id, status, payment_mode, subtotal_cents, shipping_cents, total_cents, currency, commerce_quote, guest_email, guest_expires_at, shipping_name, shipping_city, shipping_country, created_at, order_items(id, variant_id, quantity, product_title, variant_label, unit_price_cents, customer_input_snapshot)",
      )
      .eq("id", data.order_id)
      .eq("guest_token", data.token)
      .maybeSingle();
    if (error) {
      const { reportServerError } = await import("@/lib/error-reporter.server");
      await reportServerError({
        source: "guest-checkout.receipt",
        message: `guest receipt read failed: ${error.message}`,
        context: { order_id: data.order_id, code: (error as { code?: string }).code ?? null },
      });
      throw new Error("We couldn't load this receipt right now. Please try again.");
    }
    if (!order) throw new Error("Order not found");
    if (
      (order as any).guest_expires_at &&
      new Date((order as any).guest_expires_at).getTime() < Date.now()
    ) {
      throw new Error("This receipt link has expired.");
    }
    // D-117: distinguish 'no payment attempt yet' versus 'attempt in flight' so
    // the receipt says "Awaiting payment" only when nothing was ever started.
    // Fail-open to the existing "Confirming" copy if this read errors.
    const { data: paymentRows, error: paymentError } = await supabaseAdmin
      .from("payments")
      .select("id")
      .eq("order_id", data.order_id)
      .limit(1);
    // Phase E Task 3: a FREE claim writes no `commerce_quote`, so the guest
    // receipt promised "shipping to you" for a PDF. Same derivation the signed-in
    // read (`getOrderReceiptStatus`) uses; only reached once the token matched.
    const { orderFulfilmentLinesById } = await import("@/lib/store/order-fulfilment.server");
    const fulfilmentLines = await orderFulfilmentLinesById(data.order_id);
    const { user_id, ...receipt } = order;
    return {
      ...receipt,
      accountLinked: !!user_id,
      has_payment_attempt: paymentError ? true : (paymentRows ?? []).length > 0,
      fulfilment_lines: fulfilmentLines,
    };
  });

/**
 * Resend the guest sign-in magic link. Verified by order_id + guest_token
 * (never by raw email, to prevent enumeration). Throttled to 1 send / 60s
 * per email via email_send_log.
 */
export const resendGuestSignInLink = createServerFn({ method: "POST" })
  .inputValidator((d: { order_id: string; token: string }) =>
    z.object({ order_id: z.string().uuid(), token: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const rl = checkRateLimit(`guest-resend:${data.order_id}`, { limit: 3, windowMs: 120_000 });
    if (!rl.ok) throw new Error("Please wait before requesting another email.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, guest_email, guest_expires_at, shipping_name, status, payment_mode, total_cents")
      .eq("id", data.order_id)
      .eq("guest_token", data.token)
      .maybeSingle();
    if (!order || !(order as any).guest_email) throw new Error("Order not found");
    if (order.payment_mode === "sandbox" && order.total_cents > 0) throw new Error("Sandbox test orders do not send account links.");
    if (
      (order as any).guest_expires_at &&
      new Date((order as any).guest_expires_at).getTime() < Date.now()
    ) {
      throw new Error("This receipt link has expired.");
    }
    const email = String((order as any).guest_email)
      .trim()
      .toLowerCase();

    // Throttle: reject if a guest-welcome email went to this address within 60s.
    const since = new Date(Date.now() - 60_000).toISOString();
    const { data: recent } = await supabaseAdmin
      .from("email_send_log")
      .select("id, created_at")
      .eq("recipient_email", email)
      .eq("template_name", "guest-welcome")
      .gte("created_at", since)
      .limit(1);
    if (recent && recent.length > 0) {
      throw new Error("Please wait a minute before requesting another email.");
    }

    const { handleGuestResendLink } = await import("@/lib/guest-account.server");
    await handleGuestResendLink({ orderId: data.order_id, email,
      shippingName: (order as any).shipping_name ?? null });
    return { ok: true };
  });
