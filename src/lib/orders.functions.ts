import {checkoutPaymentBindingSchema,hasCheckoutPaymentBinding} from "@/lib/store/checkout-payment-binding";
import {assertQuotedStoreManualPaymentMode} from "@/lib/store/order-effect-mode";
import {parseMemberCheckoutCreation,parseMemberCheckoutReplay,parseMemberCheckoutPayment,type MemberCheckoutCreationRequest} from "@/lib/store/checkout-request-contract";
export type {MemberCheckoutCreationRequest} from "@/lib/store/checkout-request-contract";
import { createServerFn } from "@tanstack/react-start";

/**
 * The store bills in one currency. `orders.currency` is NOT NULL DEFAULT 'MYR'
 * in the schema and the checkout input carries no currency field, so this is
 * the single source both the client caller and the server resolver read.
 */
export const STORE_CURRENCY = "MYR";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { REWARDS_CATALOG } from "@/lib/rewards-catalog";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
// Review finding MINOR D. Pure, and in its own module so a happy-dom test can
// import the real reducer without dragging createServerFn/createMiddleware in
// — which is what lets the order-card test build its fixtures through the
// same function the server applies, covering the server/client seam.
import { cardOrderItems, quoteLinesForCard } from "@/lib/store/order-quote-lines";

const CANONICAL_APP_ORIGIN = "https://ilwirsports.app";
function resolveAppOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  const isOk = (o?: string | null) => {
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
  if (isOk(configured)) return configured!.replace(/\/$/, "");
  try {
    const u = getRequest()?.url;
    const reqOrigin = u ? new URL(u).origin : null;
    if (isOk(reqOrigin)) return reqOrigin!;
  } catch {
    /* ignore */
  }
  return CANONICAL_APP_ORIGIN;
}

export const getReceiptUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; ext?: string }) =>
    z
      .object({
        order_id: z.string().uuid(),
        ...checkoutPaymentBindingSchema,
        ext: z
          .string()
          .regex(/^(png|jpe?g|heic|heif)$/i)
          .default("jpg"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: order } = await supabase
      .from("orders")
      .select("id, user_id, payment_mode, commerce_quote")
      .eq("id", data.order_id)
      .maybeSingle();
    if (!order || order.user_id !== userId) throw new Error("Order not found");
    if (order.commerce_quote != null) {
      assertQuotedStoreManualPaymentMode(order.payment_mode);
      const { assertOrderRailAllowed } = await import("@/lib/payment-rails.server");
      await assertOrderRailAllowed(order.id,"duitnow");
    }

    const path = `${userId}/${order.id}-${Date.now()}.${data.ext.toLowerCase()}`;
    if(order.commerce_quote!=null&&hasCheckoutPaymentBinding(data)){const {registerCheckoutReceiptUpload}=await import("@/lib/store/checkout-payment-binding.server");await registerCheckoutReceiptUpload(order.id,userId,null,path,data);}
    const { data: signed, error } = await supabaseAdmin.storage
      .from("manual-payments")
      .createSignedUploadUrl(path);
    if (error) throw new Error(error.message);
    return { signedUrl: signed.signedUrl, path: signed.path, token: signed.token };
  });

export const getDuitnowQrPublicUrl = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({order_id:z.string().uuid(),guest_token:z.string().uuid().optional(),...checkoutPaymentBindingSchema}).strict().optional().parse(input))
  .handler(async (input) => {
  const request=input?.data;
  if(request)setResponseHeader("Cache-Control","no-store");
  try {
    // The legacy enabled flag alone is not authority to initiate a NEW payment.
    if(request){
      const {resolveOptionalRequestUserId,assertOrderBuyerAccess}=await import("@/lib/duitnow-ocr.server");
      const callerUserId=request.guest_token?null:await resolveOptionalRequestUserId();
      await assertOrderBuyerAccess({orderId:request.order_id,callerUserId,guestToken:request.guest_token??null});
      const {assertOrderRailAllowed}=await import("@/lib/payment-rails.server");
      const access=await assertOrderRailAllowed(request.order_id,"duitnow");
      if(access.domain!=="store")throw Error("Store order required");
      const {data:order,error}=await supabaseAdmin.from("orders").select("payment_mode").eq("id",request.order_id).single();
      if(error||!order)throw Error("Order unavailable");
      if(hasCheckoutPaymentBinding(request)&&request.expected_mode!==order.payment_mode)return {url:null};
      const {data:state,error:stateError}=await supabaseAdmin.rpc("admin_payment_readiness_v2");
      if(stateError||!state||(state as any).mode!==order.payment_mode||(state as any).ready?.duitnow!==true)return {url:null};
      if(order.payment_mode==="sandbox"){
        // The real destination is a separate, opt-in owner preview, never the sandbox payment rail.
        if(callerUserId){
          try{
            const {assertAdmin}=await import("@/lib/require-admin.server");
            await assertAdmin(callerUserId);
            const {data:stored,error:storedError}=await supabaseAdmin.from("hitpay_settings")
              .select("duitnow_enabled, duitnow_qr_verified_at, duitnow_qr_image_url, duitnow_account_name").eq("id",1).maybeSingle();
            if(!storedError&&stored?.duitnow_enabled===true&&stored.duitnow_qr_verified_at&&stored.duitnow_qr_image_url?.trim()&&stored.duitnow_account_name?.trim()){
              return {url:"/sandbox-duitnow-test.svg",owner_preview_url:stored.duitnow_qr_image_url};
            }
          }catch{/* Optional administrative preview cannot interrupt a test checkout. */}
        }
        return {url:"/sandbox-duitnow-test.svg"};
      }
      if(order.payment_mode!=="live")return {url:null};
    }
    // This public, order-unbound endpoint must fail closed until the payment
    // acceptance plane is explicitly verified and enabled in a later release.
    const { data: readiness, error: readinessError } = await supabaseAdmin.rpc("admin_payment_readiness_v2");
    if (readinessError || !readiness || (readiness as any).mode === "sandbox" || (readiness as { ready?: { duitnow?: boolean } }).ready?.duitnow !== true)
      return { url: null };
    const { data, error } = await supabaseAdmin
      .from("hitpay_settings")
      .select("duitnow_enabled, duitnow_qr_verified_at, duitnow_qr_image_url, duitnow_account_name")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw new Error("settings unavailable");
    if (
      !data || data.duitnow_enabled !== true || !data.duitnow_qr_verified_at ||
      !data.duitnow_qr_image_url?.trim() || !data.duitnow_account_name?.trim()
    ) return { url: null };
    return { url: data.duitnow_qr_image_url };
  } catch {
    // A failed read must not be mistaken for a deliberately disabled rail.
    throw new Error("[duitnow_qr_unavailable] Could not check the payment QR — retry or choose another method.");
  }
});

type RewardDef = (typeof REWARDS_CATALOG)[number];
// Structural shape returned to callers — an XP-unlocked reward and an
// admin-issued discount code both resolve to the same percent-off contract,
// so the existing `reward_percent` order column + totals trigger apply either
// with zero extra plumbing.
type ResolvedReward = {
  code: string;
  percent: number;
  label: string;
  level: number;
  // Fixed-amount (cents off the post-percentage product subtotal) and
  // free-shipping promo codes. `percent` stays 0 for these so the two discount
  // axes never double-count. Absent on XP-level rewards (percent-only).
  amountCents?: number;
  freeShipping?: boolean;
};

/**
 * Sum of the current user's cart lines in cents (for min-subtotal gating).
 *
 * Two things were wrong here. The cart lines were read with the CALLER's
 * credential through a product_variants -> products embed, which migration
 * 20260907040000 revokes from `authenticated`; and both reads discarded their
 * error, so any failure returned 0 — which reads as "your basket is empty" and
 * rejects a perfectly valid reward code with "minimum subtotal not met". The
 * customer is told they have not spent enough. They have.
 *
 * `carts` is still resolved with the caller's credential so RLS decides whose
 * cart this is; the catalogue join runs on the service client, scoped by the id
 * that came back.
 */
async function cartSubtotalCents(supabase: any, userId: string): Promise<number> {
  const { data: cart, error: cartError } = await supabase
    .from("carts")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  if (cartError) throw new Error(`CART_SUBTOTAL_UNAVAILABLE:${cartError.message}`);
  if (!cart?.id) return 0;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: items, error: itemsError } = await supabaseAdmin
    .from("cart_items")
    .select("quantity, product_variants:variant_id(price_cents, products:product_id(price_cents))")
    .eq("cart_id", cart.id);
  if (itemsError) throw new Error(`CART_SUBTOTAL_UNAVAILABLE:${itemsError.message}`);
  return ((items ?? []) as any[]).reduce(
    (a, it) =>
      a +
      (it.product_variants?.price_cents ?? it.product_variants?.products?.price_cents ?? 0) *
        (it.quantity ?? 0),
    0,
  );
}

/**
 * Fallback resolver for admin-issued discount codes (the `discount_codes`
 * table populated by VIP grants + level rewards). Percent codes ride the
 * `reward_percent` path; fixed `amount` codes ride `reward_amount_cents` and
 * `free_shipping` codes ride `reward_free_shipping` — all applied by the
 * orders totals trigger (see migration 20260818_amount_freeship_promo).
 * `xp_redeem` and any future kind are reported honestly as not-yet-redeemable
 * rather than failing as "unknown".
 *
 * READ VIA service_role (`supabaseAdmin`): migration 20260629152448 deliberately
 * DROPPED the authenticated SELECT policy on `discount_codes` (anti-enumeration —
 * users must not be able to list active codes). So a user-scoped client can no
 * longer read the row, which made EVERY promo return "not recognised". We instead
 * look up ONLY the exact code the user typed, server-side, and re-check
 * status='published' + window + usage + min-subtotal here — so the security
 * intent (no client-side enumeration) holds while redemption works again.
 */
/**
 * Exported for the guest checkout path. This resolver takes no userId and reads
 * only admin-issued `discount_codes` through supabaseAdmin, so it is safe for a
 * logged-out caller — unlike resolveRewardCode, which additionally resolves
 * XP-level rewards tied to a specific user. Guests are eligible for admin codes
 * only; that is the whole difference between the two paths.
 */
export async function resolveDiscountCode(
  rawCode: string,
  subtotalCents?: number,
  currency?: string,
): Promise<
  | { ok: true; reward: ResolvedReward; discountCodeId: string }
  | { ok: false; reason: "unknown" | "expired" | "locked"; message: string }
> {
  const code = rawCode.trim().toUpperCase();
  if (code.startsWith("ILWIR-")) return {ok:false,reason:"locked",message:"Account reward unavailable. Review your reward and refresh checkout."};
  // XP-level reward codes are account-bound (resolveRewardCode). A published
  // discount_codes row with the same name must never make them redeemable by guests.
  if (REWARDS_CATALOG.some((r) => r.code.toUpperCase() === code))
    return { ok: false, reason: "locked", message: "This code is only available to signed-in members." };
  const { data: dc, error: discountReadError } = await supabaseAdmin
    .from("discount_codes")
    .select("id, code, kind, value, starts_at, ends_at, max_uses, used_count, min_subtotal_cents, status, notes")
    .ilike("code", code)
    .eq("status", "published")
    .maybeSingle();
  if (discountReadError) throw new Error("Promo eligibility could not be verified. Please try again.");
  if (!dc) return { ok: false, reason: "unknown", message: `Code ${code} is not recognised.` };

  const now = Date.now();
  if (dc.starts_at && new Date(dc.starts_at).getTime() > now)
    return { ok: false, reason: "locked", message: "This code isn't active yet." };
  if (dc.ends_at && new Date(dc.ends_at).getTime() <= now)
    return { ok: false, reason: "expired", message: "This code has expired." };
  if (dc.max_uses != null && (dc.used_count ?? 0) >= dc.max_uses)
    return { ok: false, reason: "expired", message: "This code has reached its usage limit." };

  const targetCurrency = (currency ?? "MYR").trim().toUpperCase();
  const codeCurrency = (
    (dc as any).currency ||
    dc.notes?.match(/(?:currency|curr)[:=]\s*([a-zA-Z]{3})/i)?.[1]
  )?.trim()?.toUpperCase();

  if (
    codeCurrency &&
    targetCurrency &&
    codeCurrency !== targetCurrency &&
    codeCurrency !== "MYR"
  ) {
    return {
      ok: false,
      reason: "locked",
      message: `Code ${dc.code} is valid only in ${codeCurrency}.`,
    };
  }
  if (
    typeof subtotalCents === "number" &&
    (dc.min_subtotal_cents ?? 0) > 0 &&
    subtotalCents < dc.min_subtotal_cents
  ) {
    return {
      ok: false,
      reason: "locked",
      message: `Add ${(dc.min_subtotal_cents / 100).toFixed(2)} min subtotal to use ${dc.code}.`,
    };
  }
  const label = "Promo code";
  if (dc.kind === "percent") {
    const percent = Math.max(0, Math.min(100, Number(dc.value) || 0));
    if (percent <= 0)
      return { ok: false, reason: "unknown", message: `Code ${dc.code} has no value.` };
    return { ok: true, discountCodeId: dc.id, reward: { code: dc.code, percent, label, level: 0 } };
  }
  if (dc.kind === "amount") {
    // `value` holds the fixed discount in CENTS for amount codes.
    const amountCents = Math.max(0, Math.round(Number(dc.value) || 0));
    if (amountCents <= 0)
      return { ok: false, reason: "unknown", message: `Code ${dc.code} has no value.` };
    return {
      ok: true,
      discountCodeId: dc.id,
      reward: { code: dc.code, percent: 0, label, level: 0, amountCents },
    };
  }
  if (dc.kind === "free_shipping") {
    return {
      ok: true,
      discountCodeId: dc.id,
      reward: { code: dc.code, percent: 0, label, level: 0, freeShipping: true },
    };
  }
  // xp_redeem (or any future kind) is not a checkout money discount.
  return {
    ok: false,
    reason: "locked",
    message: "This promo type isn't redeemable at checkout yet.",
  };
}

export async function resolveRewardCode(
  supabase: any,
  userId: string,
  rawCode: string,
  subtotalCents?: number,
  currency?: string,
): Promise<
  | { ok: true; reward: ResolvedReward; discountCodeId?: string }
  | { ok: false; reason: "unknown" | "expired" | "locked"; message: string; reward?: ResolvedReward }
> {
  const code = rawCode.trim().toUpperCase();
  if (code.startsWith("ILWIR-")) return {ok:false,reason:"locked",message:"Account reward unavailable. Review your reward and refresh checkout."};
  const def = REWARDS_CATALOG.find((r) => r.code === code);
  // Not an XP-level reward → try the admin-issued discount_codes table.
  // return resolveDiscountCode(rawCode, subtotalCents);
  if (!def) return resolveDiscountCode(rawCode, subtotalCents, currency);

  const { data: unlock } = await supabase
    .from("reward_unlocks")
    .select("reward_code, expires_at")
    .eq("user_id", userId)
    .eq("reward_code", def.code)
    .maybeSingle();

  if (!unlock) {
    return {
      ok: false,
      reason: "locked",
      message: `Reach Level ${def.level} to unlock ${def.code}.`,
      reward: def,
    };
  }
  if (unlock.expires_at && new Date(unlock.expires_at).getTime() <= Date.now()) {
    return {
      ok: false,
      reason: "expired",
      message: "This reward expired — keep playing to unlock it again.",
      reward: def,
    };
  }
  return { ok: true, reward: def };
}

export const validateRewardCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { code: string }) =>
    z.object({ code: z.string().trim().min(2).max(40) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const code = data.code.trim().toUpperCase();
    if (code.startsWith("ILWIR-")) {
      // Only the verified account's own grant may be accepted. This validation
      // does not promise a discount: checkout re-quotes every line and margin.
      const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
      const grant=await (await import("@/lib/store/free-reward-quote.server")).readFreeRewardQuote(supabaseAdmin as any,userId);
      if(grant.status!=="available"||grant.code!==code)return {valid:false as const,reason:"locked" as const,message:"This account reward is not available.",code};
      return {valid:true as const,code,percent:grant.percent,amountCents:0,freeShipping:false,label:"Account reward (subject to checkout eligibility)",level:0};
    }
    const subtotal = await cartSubtotalCents(supabase, userId);
    const res = await resolveRewardCode(supabase, userId, data.code, subtotal);
    if (res.ok) {
      return {
        valid: true as const,
        code: res.reward.code,
        percent: res.reward.percent,
        amountCents: res.reward.amountCents ?? 0,
        freeShipping: res.reward.freeShipping ?? false,
        label: res.reward.label,
        level: res.reward.level,
      };
    }
    return {
      valid: false as const,
      reason: res.reason,
      message: res.message,
      code: res.reward?.code ?? data.code.trim().toUpperCase(),
    };
  });

// Name + phone are always required (HitPay payer + order contact). The postal
// fields are OPTIONAL at the schema level so digital-only carts (XP Boost
// Power-Ups) can check out with no address — physical orders re-require them in
// the handler once the cart is known to contain a shippable item.
// Read-only recovery of the original attempt does not require the lost
// form values or an existing cart. Authentication supplies the actor.
const MemberCreationRecoverySchema=z.object({creation_request_id:z.string().uuid(),expected_quote_hash:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export const recoverMemberCheckoutCreation=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:z.infer<typeof MemberCreationRecoverySchema>)=>MemberCreationRecoverySchema.parse(d))
 .handler(async({data,context})=>{
   const {bindCheckoutRecovery}=await import("@/lib/store/checkout-creation-binding.server");
   const {readCheckoutCreation}=await import("@/lib/commerce-order.server");
   return readCheckoutCreation(bindCheckoutRecovery(data,(context as any).userId,data.expected_quote_hash));
 });

export const getMemberCheckoutRecoveryJourney=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:z.infer<typeof MemberCreationRecoverySchema>)=>MemberCreationRecoverySchema.parse(d))
 .handler(async({data,context})=>{
   const {bindCheckoutRecovery}=await import("@/lib/store/checkout-creation-binding.server");
   const {readCheckoutJourney}=await import("@/lib/commerce-order.server");
   return readCheckoutJourney(bindCheckoutRecovery(data,(context as any).userId,data.expected_quote_hash));
 });

export const replayMemberCheckoutCreation=createServerFn({method:"POST"})
 .middleware([requireSupabaseAuth])
 .inputValidator((d:{order_id:string;checkout_request:MemberCheckoutCreationRequest})=>
   parseMemberCheckoutReplay(d))
 .handler(async({data,context})=>{
   const {replayExistingCheckout}=await import("@/lib/commerce-order.server");
   return replayExistingCheckout({actor:(context as any).userId,orderId:data.order_id,request:data.checkout_request});
 });

export const createOrderFromCart = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: MemberCheckoutCreationRequest) => parseMemberCheckoutCreation(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const {bindCheckoutCreation}=await import("@/lib/store/checkout-creation-binding.server");
    const {createQuotedOrder,recoverQuotedOrder}=await import("@/lib/commerce-order.server");
    const binding=bindCheckoutCreation(data,userId,data);
    const existing=await recoverQuotedOrder(binding,data);
    if(existing)return existing;
    const { data: cart, error: cartError } = await supabase.from("carts")
      .select("id").eq("user_id", userId).maybeSingle();
    if (cartError) throw new Error("Your cart could not be loaded.");
    if (!cart) throw new Error("Cart not found");
    const { data: items, error: itemsError } = await supabase.from("cart_items")
      .select("id, variant_id, quantity, customer_input_snapshot").eq("cart_id", cart.id);
    if (itemsError) throw new Error("Your cart could not be loaded.");
    if (!items?.length) throw new Error("Your cart is empty");
    const order = await createQuotedOrder({
      ...data, shipping_country: data.shipping_country ?? "MY", items: items.map((item: {
        variant_id: string; quantity: number; customer_input_snapshot: unknown;
      }) => ({
        variant_id: item.variant_id, quantity: item.quantity,
        ...(item.customer_input_snapshot && typeof item.customer_input_snapshot === "object" &&
          !Array.isArray(item.customer_input_snapshot) ? {
          customization: {
            config_revision: String((item.customer_input_snapshot as Record<string, unknown>).config_revision ?? ""),
            values: (item.customer_input_snapshot as Record<string, unknown>).values as Record<string, string>,
          },
        } : {}),
      })),
    }, userId, undefined, binding, data, {id:cart.id,items});
    // The canonical RPC clears the locked, verified cart in the same transaction.
    // No post-commit deletion or retry against a newly populated cart.
    return order;
  });

export const getMyOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { supabase, userId } = context as any;
    const { data, error } = await supabase
      .from("orders")
      .select(
        // Projection gap: `tracking_number` was never selected, so a customer
        // whose order had shipped could not see that anywhere in the app — the
        // list rendered "SHIPPED" and nothing else. The parcel details live in
        // columns this query has to actually ask for.
        //
        // Phase E reads `commerce_quote` (orders.commerce_quote, jsonb, present
        // since the quoted-order migration — verified in
        // src/integrations/supabase/types.ts and read the same way by
        // guest-checkout.functions.ts and payment-debug.functions.ts). Without
        // it the card cannot tell a download from a parcel, so it showed a
        // shipping journey to someone who had bought a PDF.
        //
        // It is selected whole and then REDUCED to `quote_lines` before the
        // response leaves the server (review finding MINOR D). The SQL still
        // reads the column because the reduction the card wants — two keys from
        // inside each element of a jsonb ARRAY — is not something a PostgREST
        // `->` projection can express, and this file's own history is the
        // argument against guessing at select syntax: naming a column Postgres
        // did not have made it reject the WHOLE statement and blank the
        // customer's orders page. The cost that actually grows without bound is
        // the serialised response, and that is what the reduction bounds.
        // A23: signed-in customer may SELECT payment_mode (confirmed production
        // has_column_privilege). The savings banner needs it to exclude paid
        // sandbox/free orders; status alone is insufficient.
        "id, status, payment_mode, total_cents, member_discount_cents, currency, created_at, tracking_number, commerce_quote, order_items(id, variant_id, quantity, product_title, variant_label, unit_price_cents, customer_input_snapshot)",
      )
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    // Drop the money snapshot here, once, so neither return path below can
    // forget to. `commerce_quote` is deleted, not overwritten, so a stale
    // consumer fails loudly instead of silently reading an empty object.
    const rows = [];
    const rawVariantIdsByOrder = new Map<string, Array<{ variant_id: string; product_title: string }>>();
    const allVariantIds = new Set<string>();
    for (const row of data ?? []) {
      const { commerce_quote, ...rest } = row;
      let quote_lines = quoteLinesForCard(commerce_quote);
      if (quote_lines === null) {
        // Only caller-owned rows reach this privileged legacy/free-claim read.
        const { orderFulfilmentLinesById } = await import("@/lib/store/order-fulfilment.server");
        const lines = await orderFulfilmentLinesById(row.id);
        quote_lines = lines === null ? null : quoteLinesForCard({ lines });
      }
      const linePairs: Array<{ variant_id: string; product_title: string }> = [];
      for (const it of (rest.order_items ?? []) as any[]) {
        if (typeof it?.variant_id === "string" && it.variant_id) {
          allVariantIds.add(it.variant_id);
          linePairs.push({ variant_id: it.variant_id, product_title: String(it.product_title ?? "Product") });
        }
      }
      rawVariantIdsByOrder.set(row.id, linePairs);
      // C2-02: each item carries its own delivery read from its quote line, and
      // `variant_id` is dropped here so it never leaves the server.
      rows.push({ ...rest, quote_lines, order_items: cardOrderItems(rest.order_items, commerce_quote) });
    }

    // Resolve safe product review targets (productId, slug, title, kind) + caller's own reviews.
    const variantMetaById = new Map<
      string,
      { productId: string; productSlug: string | null; productTitle: string; productKind: string | null; deliveryMethod: string | null }
    >();
    const myReviewsByProduct = new Map<
      string,
      { id: string; rating: number; body: string | null; photo_url: string | null }
    >();
    if (allVariantIds.size > 0) {
      try {
        const { data: vRows } = await (supabaseAdmin as any)
          .from("product_variants")
          .select("id, product_id, products:product_id(id, slug, title, product_kind, delivery_method)")
          .in("id", Array.from(allVariantIds));
        const productIds = new Set<string>();
        for (const v of (vRows ?? []) as any[]) {
          const p = v.products;
          if (!v.id || !v.product_id) continue;
          productIds.add(v.product_id);
          variantMetaById.set(v.id, {
            productId: v.product_id,
            productSlug: p?.slug ?? null,
            productTitle: p?.title ?? "Product",
            productKind: p?.product_kind ?? null,
            deliveryMethod: p?.delivery_method ?? null,
          });
        }
        if (productIds.size > 0) {
          const { data: myRevRows } = await (supabaseAdmin as any)
            .from("reviews")
            .select("id, product_id, rating, body, photo_url")
            .eq("user_id", userId)
            .in("product_id", Array.from(productIds));
          for (const rv of (myRevRows ?? []) as any[]) {
            if (rv.product_id) {
              myReviewsByProduct.set(rv.product_id, {
                id: rv.id,
                rating: Number(rv.rating) || 0,
                body: rv.body ?? null,
                photo_url: rv.photo_url ?? null,
              });
            }
          }
        }
      } catch (revErr) {
        console.warn("[getMyOrders] review target hydration failed", (revErr as Error).message);
      }
    }

    // carrier / tracking_url arrive with migration 20260828170000. Naming a
    // column that does not exist yet makes Postgres reject the WHOLE statement
    // (42703), which would blank the customer's orders page — so they are read
    // in tolerant follow-up passes instead of widening the query above.
    const ids = rows.map((r: any) => r.id).filter(Boolean);
    let enriched = rows;
    if (ids.length) {
      const [{ data: shipments, error: shipErr }, { data: pricing, error: priceErr }] = await Promise.all([
        supabase.from("orders").select("id, carrier, tracking_url").in("id", ids),
        supabase
          .from("orders")
          .select(
            "id, subtotal_cents, shipping_cents, member_tier_snapshot, member_discount_pct, member_shipping_discount_cents, signup_discount_cents, signup_discount_pct, bundle_discount_cents, volume_discount_cents, reward_code, reward_amount_cents, reward_shipping_discount_cents, reservation_expires_at, reservation_released",
          )
          .in("id", ids),
      ]);
      const shipById = !shipErr && shipments ? new Map(shipments.map((sRow: any) => [sRow.id, sRow])) : null;
      const priceById = !priceErr && pricing ? new Map(pricing.map((pRow: any) => [pRow.id, pRow])) : null;
      enriched = rows.map((r: any) => {
        const seenProd = new Set<string>();
        const reviewable_products = [];
        for (const pair of rawVariantIdsByOrder.get(r.id) ?? []) {
          const meta = variantMetaById.get(pair.variant_id);
          if (!meta || seenProd.has(meta.productId)) continue;
          seenProd.add(meta.productId);
          reviewable_products.push({
            ...meta,
            productTitle: meta.productTitle || pair.product_title,
            existingReview: myReviewsByProduct.get(meta.productId) ?? null,
          });
        }
        return {
          ...r,
          reviewable_products,
          carrier: (shipById?.get(r.id) as any)?.carrier ?? null,
          tracking_url: (shipById?.get(r.id) as any)?.tracking_url ?? null,
          ...(priceById?.get(r.id) ?? {}),
        };
      });
    }
    return enriched;
  });

export const getOrderDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { supabase, userId } = context as any;
    const { data: order, error } = await supabase
      .from("orders")
      .select(
        "*, order_items(*), payments(id, provider, status, amount_cents, currency, provider_ref, created_at)",
      )
      .eq("id", data.id)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!order) throw new Error("Order not found");
    return order;
  });

/** Existing competition callers keep their request shape; never a Store writer.
 * Exact retries use the same locked receipt authority, even if the rail later closes. */
export const submitDuitNowProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; receipt_path: string }) =>
    z.object({ order_id: z.string().uuid(), receipt_path: z.string().min(3).max(500) }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as {userId:string};
    const { isReceiptIdentifier } = await import("@/lib/store/digital-journey-evidence");
    const prefix=userId+"/"+data.order_id+"-";
    if(!isReceiptIdentifier(userId)||!data.receipt_path.startsWith(prefix)||!/^\d{1,20}\.(png|jpe?g|heic|heif)$/.test(data.receipt_path.slice(prefix.length)))throw Error("Invalid receipt path");
    const {data:order,error:readError}=await supabaseAdmin.from("orders").select("id,user_id,commerce_quote").eq("id",data.order_id).eq("user_id",userId).maybeSingle();
    if(readError||!order||order.user_id!==userId)throw Error("Order not found");
    if(order.commerce_quote!=null)throw Error("CHECKOUT_CLIENT_UPDATE_REQUIRED: Refresh Store checkout to recover your original order.");
    type Rpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
    const rpc=(supabaseAdmin as unknown as {rpc:Rpc}).rpc.bind(supabaseAdmin);
    const lookup=async(allow:boolean)=>{
      const {data:raw,error}=await rpc("submit_competition_duitnow_proof_v1",{p_order_id:order.id,p_actor:userId,p_path:data.receipt_path,p_allow_create:allow});
      if(error||!raw||typeof raw!=="object")throw Error("Receipt confirmation unavailable. Check Orders before retrying.");
      return raw as Record<string,unknown>;
    };
    let receipt=await lookup(false);
    const expected={actor:userId,order:order.id,path:data.receipt_path};
    const {assertManualProofReadOnly,verifyManualProofReceipt}=await import("@/lib/store/checkout-client-evidence");
    assertManualProofReadOnly(receipt,expected);
    if(receipt.state==="absent"){
      // payment.duitnow_enabled alone is not authoritative; resolve the existing server rail matrix.
      const {assertOrderRailAllowed}=await import("@/lib/payment-rails.server");
      try {
        const {domain}=await assertOrderRailAllowed(order.id,"duitnow");
        if(domain!=="flex_league"&&domain!=="team_league")throw Error("CHECKOUT_CLIENT_UPDATE_REQUIRED: Refresh Store checkout to recover your original order.");
      } catch(e) {
        const message=(e as Error).message??"";
        if(message.includes("[rail_not_ready]")||message.includes("disabled"))throw Error(message+" (DuitNow payments are currently disabled)");
        throw e;
      }
      receipt=await lookup(true);
    }
    const verified=verifyManualProofReceipt({...receipt,ok:true,whatsapp_number:null},{...expected,reconcile:false});
    if(verified.created&&(verified.payment_status!=="pending_review"||verified.order_status!=="pending_review"))throw Error("manual_proof_unverified");
    let receiptStatus:"pending"|"analyzed"|"ocr_failed"="pending";
    let whatsappNumber:string|null=null;
    if(verified.created){
      try {const {runDuitNowReceiptOcr}=await import("@/lib/duitnow-ocr.server");receiptStatus=(await runDuitNowReceiptOcr(verified.payment_id,userId)).receipt_status;}catch{receiptStatus="ocr_failed";}
      try {const {notifyAdmins}=await import("@/lib/notify-admins.server");await notifyAdmins({title:"New DuitNow receipt to review",body:"A competition order is awaiting verification.",url:"/admin/payments",dedupeKey:"duitnow-proof:"+verified.payment_id,event:"payment_to_review",source:"orders.competition_duitnow_proof"});}catch{/* receipt already committed */}
      try {await supabaseAdmin.rpc("create_notification",{_user_id:userId,_type:"payment_submitted",_title:"Receipt received - pending review",_body:"We have received your DuitNow receipt.",_link:"/orders"});}catch{/* receipt already committed */}
      try {const {data:dep}=await supabaseAdmin.from("store_deployment").select("whatsapp_order_number").eq("id",true).maybeSingle();whatsappNumber=dep?.whatsapp_order_number??null;}catch{/* optional contact */}
    }
    return {ok:true as const,payment_id:verified.payment_id,receipt_status:receiptStatus,whatsapp_number:whatsappNumber,created:verified.created};
  });

/** Store-only atomic receipt authority. No fallback to competition receipt creation. */
export const submitStoreDuitNowProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { order_id: string; receipt_path: string; reconcile_only?:boolean }) => z.object({ order_id: z.string().uuid(), receipt_path: z.string().min(3).max(500),reconcile_only:z.boolean().optional(),...checkoutPaymentBindingSchema }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as {userId:string};
    const { isReceiptIdentifier } = await import("@/lib/store/digital-journey-evidence");
    const prefix = userId + "/" + data.order_id + "-";
    if (!isReceiptIdentifier(userId) || !data.receipt_path.startsWith(prefix) || !/^\d{1,20}\.(png|jpe?g|heic|heif)$/.test(data.receipt_path.slice(prefix.length))) throw new Error("Invalid receipt path");
    const {data:order,error:readError}=await supabaseAdmin.from("orders").select("id,user_id,status,total_cents,currency,commerce_quote,payment_mode,reservation_expires_at,reservation_released,guest_expires_at").eq("id",data.order_id).eq("user_id",userId).maybeSingle();
    if(readError||!order||order.user_id!==userId)throw new Error("Order not found");
    const {hashCommerceQuote,COMMERCE_QUOTE_VERSION,PERSONALIZED_COMMERCE_QUOTE_VERSION}=await import("@/lib/commerce-quote");
    const q=order.commerce_quote as any;
    if(!q||![COMMERCE_QUOTE_VERSION,PERSONALIZED_COMMERCE_QUOTE_VERSION].includes(q.quote_version)||!/^[a-f0-9]{64}$/.test(q.quote_hash))throw new Error("Order quote unavailable");
    const {quote_hash,...contents}=q;
    if((await hashCommerceQuote(contents)).quote_hash!==quote_hash||q.grand_total_cents!==order.total_cents||q.currency!==order.currency)throw new Error("Order quote unavailable");
    type Rpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
    const rpc=(supabaseAdmin as unknown as {rpc:Rpc}).rpc.bind(supabaseAdmin);
    const lookup=async(allow:boolean)=>{const bound=hasCheckoutPaymentBinding(data);if(allow&&bound&&order.payment_mode!==data.expected_mode)throw Error("checkout_payment_binding_changed");const {data:raw,error}=await rpc(bound?"claim_store_manual_payment_v2":"submit_store_duitnow_proof_v1",{p_order_id:order.id,p_actor:userId,p_path:data.receipt_path,p_quote_hash:quote_hash,p_allow_create:allow,...(bound?{p_guest_token:null,p_rail:"duitnow",p_mode:data.expected_mode,p_revision:data.payment_revision}:{})});if(error||!raw||typeof raw!=="object")throw new Error("Receipt confirmation unavailable. Check Orders before retrying.");return raw as Record<string,unknown>;};
    let receipt=await lookup(false);
    const {assertManualProofReadOnly,verifyManualProofReceipt}=await import("@/lib/store/checkout-client-evidence");
    const expected={actor:userId,order:order.id,path:data.receipt_path};
    assertManualProofReadOnly(receipt,expected);
    // A reconciliation request is a separate, terminal, lookup-only branch.
    if(data.reconcile_only){
      if(receipt.state==="absent"||receipt.created!==false)throw Error("Receipt not yet verified. No new payment was submitted.");
      const verified=verifyManualProofReceipt({...receipt,ok:true,whatsapp_number:null},{...expected,reconcile:true});
      return {ok:true as const,payment_id:verified.payment_id,order_id:order.id,actor_id:userId,receipt_path:data.receipt_path,receipt_status:"pending" as const,whatsapp_number:null,created:false as const,payment_status:verified.payment_status,order_status:verified.order_status};
    }
    let preparedScan:Awaited<ReturnType<typeof import("@/lib/duitnow-ocr.server").inspectStoreReceiptBeforeClaim>>|undefined;
    if(receipt.state==="absent"&&receipt.order_id===order.id&&receipt.actor_id===userId){
      assertQuotedStoreManualPaymentMode(order.payment_mode);
      const {assertOrderRailAllowed}=await import("@/lib/payment-rails.server");const {domain}=await assertOrderRailAllowed(order.id,"duitnow");if(domain!=="store")throw new Error("Manual receipt must use its own order authority");
      const {requirePayableQuote}=await import("@/lib/commerce-payment.server");await requirePayableQuote(order);
      const {inspectStoreReceiptBeforeClaim}=await import("@/lib/duitnow-ocr.server");
      preparedScan=await inspectStoreReceiptBeforeClaim(data.receipt_path,order.total_cents,order.currency,order.payment_mode);
      if(!preparedScan.ok){
        receipt=await lookup(false);
        assertManualProofReadOnly(receipt,expected);
        if(receipt.state==="absent")return {ok:false as const,created:false as const,order_id:order.id,actor_id:userId,receipt_path:data.receipt_path,receipt_rejection:preparedScan.reason};
      }else receipt=await lookup(true);
    }
    const verified=verifyManualProofReceipt({...receipt,ok:true,whatsapp_number:null},{...expected,reconcile:false});
    if(verified.created&&(verified.payment_status!=="pending_review"||verified.order_status!=="pending_review"))throw Error("manual_proof_unverified");
    const paymentId=verified.payment_id;
    let receiptStatus:"pending"|"analyzed"|"ocr_failed"="pending";
    let receiptConfidence:"high_confidence"|"needs_review"|"mismatch"="needs_review";
    if(verified.created){
      assertQuotedStoreManualPaymentMode(order.payment_mode);
      try { const {runDuitNowReceiptOcr}=await import("@/lib/duitnow-ocr.server"); const outcome=await runDuitNowReceiptOcr(paymentId,userId,preparedScan?.ok?preparedScan.scan:undefined);receiptStatus=outcome.receipt_status;receiptConfidence=outcome.confidence; } catch {receiptStatus="ocr_failed";}
      if(order.payment_mode==="live")try { const {notifyAdmins}=await import("@/lib/notify-admins.server"); await notifyAdmins({title:"New DuitNow receipt to review",body:"A store order is awaiting verification.",url:"/admin/payments",dedupeKey:"duitnow-proof:"+paymentId,event:"payment_to_review",source:"orders.duitnow_proof"}); } catch { /* committed receipt must remain recoverable */ }
      if(order.payment_mode==="live")try { await supabaseAdmin.rpc("create_notification",{_user_id:userId,_type:"payment_submitted",_title:"Receipt received - pending review",_body:"We have received your DuitNow receipt.",_link:"/orders"}); } catch { /* non-authoritative notification */ }
    }
    let whatsappNumber:string|null=null;
    if(order.payment_mode==="live"&&!data.reconcile_only&&verified.created)try {const {data:dep}=await supabaseAdmin.from("store_deployment").select("whatsapp_order_number").eq("id",true).maybeSingle();whatsappNumber=dep?.whatsapp_order_number??null;}catch { /* contact is optional after commit */ }
    return {ok:true as const,payment_id:paymentId,order_id:order.id,actor_id:userId,receipt_path:data.receipt_path,receipt_status:receiptStatus,receipt_confidence:receiptConfidence,whatsapp_number:whatsappNumber,created:verified.created,payment_status:verified.payment_status,order_status:verified.order_status};
  });

export const getGuestStoreReceiptUploadUrl = createServerFn({method:"POST"})
  .inputValidator((input:unknown)=>z.object({order_id:z.string().uuid(),guest_token:z.string().uuid(),...checkoutPaymentBindingSchema,ext:z.string().regex(/^(png|jpe?g|heic|heif)$/i).default("jpg")}).strict().parse(input))
  .handler(async ({data})=>{
    setResponseHeader("Cache-Control","no-store");
    const {assertOrderBuyerAccess}=await import("@/lib/duitnow-ocr.server");
    await assertOrderBuyerAccess({orderId:data.order_id,callerUserId:null,guestToken:data.guest_token});
    const {data:order,error}=await supabaseAdmin.from("orders").select("id,status,user_id,payment_mode,commerce_quote").eq("id",data.order_id).maybeSingle();
    if(error||!order||order.user_id!==null||order.status!=="pending"||!order.commerce_quote)throw Error("Order unavailable");
    assertQuotedStoreManualPaymentMode(order.payment_mode);
    const {assertOrderRailAllowed}=await import("@/lib/payment-rails.server");
    if((await assertOrderRailAllowed(order.id,"duitnow")).domain!=="store")throw Error("Store order required");
    const path=order.id+"/"+order.id+"-"+Date.now()+"."+data.ext.toLowerCase();
    if(hasCheckoutPaymentBinding(data)){const {registerCheckoutReceiptUpload}=await import("@/lib/store/checkout-payment-binding.server");await registerCheckoutReceiptUpload(order.id,null,data.guest_token,path,data);}
    const {data:signed,error:uploadError}=await supabaseAdmin.storage.from("manual-payments").createSignedUploadUrl(path);
    if(uploadError||!signed)throw Error("Receipt upload unavailable");
    return {signedUrl:signed.signedUrl,path:signed.path,token:signed.token};
  });

export const submitGuestStoreDuitNowProof = createServerFn({ method: "POST" })
  .inputValidator((d: { order_id: string; guest_token:string; receipt_path: string; reconcile_only?:boolean }) => z.object({ order_id: z.string().uuid(), guest_token:z.string().uuid(), receipt_path: z.string().min(3).max(500),reconcile_only:z.boolean().optional(),...checkoutPaymentBindingSchema }).strict().parse(d))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control","no-store");
    const {assertOrderBuyerAccess}=await import("@/lib/duitnow-ocr.server");
    await assertOrderBuyerAccess({orderId:data.order_id,callerUserId:null,guestToken:data.guest_token});
    const userId=data.order_id;
    const { isReceiptIdentifier } = await import("@/lib/store/digital-journey-evidence");
    const prefix = userId + "/" + data.order_id + "-";
    if (!isReceiptIdentifier(userId) || !data.receipt_path.startsWith(prefix) || !/^\d{1,20}\.(png|jpe?g|heic|heif)$/.test(data.receipt_path.slice(prefix.length))) throw new Error("Invalid receipt path");
    const {data:order,error:readError}=await supabaseAdmin.from("orders").select("id,user_id,status,total_cents,currency,commerce_quote,payment_mode,reservation_expires_at,reservation_released,guest_expires_at").eq("id",data.order_id).is("user_id",null).maybeSingle();
    if(readError||!order||order.user_id!==null)throw new Error("Order not found");
    const {hashCommerceQuote,COMMERCE_QUOTE_VERSION,PERSONALIZED_COMMERCE_QUOTE_VERSION}=await import("@/lib/commerce-quote");
    const q=order.commerce_quote as any;
    if(!q||![COMMERCE_QUOTE_VERSION,PERSONALIZED_COMMERCE_QUOTE_VERSION].includes(q.quote_version)||!/^[a-f0-9]{64}$/.test(q.quote_hash))throw new Error("Order quote unavailable");
    const {quote_hash,...contents}=q;
    if((await hashCommerceQuote(contents)).quote_hash!==quote_hash||q.grand_total_cents!==order.total_cents||q.currency!==order.currency)throw new Error("Order quote unavailable");
    type Rpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
    const rpc=(supabaseAdmin as unknown as {rpc:Rpc}).rpc.bind(supabaseAdmin);
    const lookup=async(allow:boolean)=>{const bound=hasCheckoutPaymentBinding(data);if(allow&&bound&&order.payment_mode!==data.expected_mode)throw Error("checkout_payment_binding_changed");const {data:raw,error}=await rpc(bound?"claim_store_manual_payment_v2":"claim_store_manual_payment_v1",{p_order_id:order.id,p_actor:null,p_guest_token:data.guest_token,p_rail:"duitnow",p_path:data.receipt_path,p_quote_hash:quote_hash,p_allow_create:allow,...(bound?{p_mode:data.expected_mode,p_revision:data.payment_revision}:{})});if(error||!raw||typeof raw!=="object")throw new Error("Receipt confirmation unavailable. Check Orders before retrying.");return raw as Record<string,unknown>;};
    let receipt=await lookup(false);
    const {assertManualProofReadOnly,verifyManualProofReceipt}=await import("@/lib/store/checkout-client-evidence");
    const expected={actor:userId,order:order.id,path:data.receipt_path};
    assertManualProofReadOnly(receipt,expected);
    // A reconciliation request is a separate, terminal, lookup-only branch.
    if(data.reconcile_only){
      if(receipt.state==="absent"||receipt.created!==false)throw Error("Receipt not yet verified. No new payment was submitted.");
      const verified=verifyManualProofReceipt({...receipt,ok:true,whatsapp_number:null},{...expected,reconcile:true});
      return {ok:true as const,payment_id:verified.payment_id,order_id:order.id,actor_id:userId,receipt_path:data.receipt_path,receipt_status:"pending" as const,whatsapp_number:null,created:false as const,payment_status:verified.payment_status,order_status:verified.order_status};
    }
    let preparedScan:Awaited<ReturnType<typeof import("@/lib/duitnow-ocr.server").inspectStoreReceiptBeforeClaim>>|undefined;
    if(receipt.state==="absent"&&receipt.order_id===order.id&&receipt.actor_id===userId){
      assertQuotedStoreManualPaymentMode(order.payment_mode);
      const {assertOrderRailAllowed}=await import("@/lib/payment-rails.server");const {domain}=await assertOrderRailAllowed(order.id,"duitnow");if(domain!=="store")throw new Error("Manual receipt must use its own order authority");
      const {requirePayableQuote}=await import("@/lib/commerce-payment.server");await requirePayableQuote(order);
      const {inspectStoreReceiptBeforeClaim}=await import("@/lib/duitnow-ocr.server");
      preparedScan=await inspectStoreReceiptBeforeClaim(data.receipt_path,order.total_cents,order.currency,order.payment_mode);
      if(!preparedScan.ok){
        // The scanner could not look at the receipt. That is not the same as the scanner looking and
        // finding a problem, and it must not be treated as one: a customer who has already sent money
        // by DuitNow gets refused before anything is written, and nothing records that it happened.
        //
        // So "unavailable" carries on to the claim and lets the receipt reach manual review, which is
        // exactly where it went before OCR existed. Every CONTENT verdict - amount mismatch, wrong
        // recipient, not a completed transfer, missing fields - still refuses here, unchanged.
        const scannerUnavailable = preparedScan.reason === "receipt_scan_unavailable";
        if (!scannerUnavailable) {
          receipt=await lookup(false);
          assertManualProofReadOnly(receipt,expected);
          if(receipt.state==="absent"){
            // NIL uuid: a guest refusal happens before any identity-bearing action exists, so there
            // is no human identity to attribute this to. NIL means exactly that - never "we did not
            // look". Never the order id: it would insert cleanly (no FK) and read as a real admin.
            // Same meaning as admin-articles' pre-auth rejection.
            const { recordAdminAuditWithResult } = await import("@/lib/admin-audit.server");
            const audit = await recordAdminAuditWithResult({
              actorId: "00000000-0000-0000-0000-000000000000",
              actorEmail: null,
              action: "store.receipt_rejected_preclaim",
              resourceType: "orders",
              resourceId: order.id,
              metadata: { reason: preparedScan.reason },
            });
            if (!audit.ok) {
              // Loud, and still non-blocking: the refusal is correct whether or not the row lands.
              console.error("[submitGuestStoreDuitNowProof] refusal audit insert failed", {
                order_id: order.id,
                reason: preparedScan.reason,
                error: audit.error,
              });
            }
            return {ok:false as const,created:false as const,order_id:order.id,actor_id:userId,receipt_path:data.receipt_path,receipt_rejection:preparedScan.reason};
          }
        } else {
          receipt=await lookup(true);
        }
      }else receipt=await lookup(true);
    }
    const verified=verifyManualProofReceipt({...receipt,ok:true,whatsapp_number:null},{...expected,reconcile:false});
    if(verified.created&&(verified.payment_status!=="pending_review"||verified.order_status!=="pending_review"))throw Error("manual_proof_unverified");
    const paymentId=verified.payment_id;
    let receiptStatus:"pending"|"analyzed"|"ocr_failed"="pending";
    let receiptConfidence:"high_confidence"|"needs_review"|"mismatch"="needs_review";
    if(verified.created){
      assertQuotedStoreManualPaymentMode(order.payment_mode);
      try { const {runDuitNowReceiptOcr}=await import("@/lib/duitnow-ocr.server"); const outcome=await runDuitNowReceiptOcr(paymentId,null,preparedScan?.ok?preparedScan.scan:undefined);receiptStatus=outcome.receipt_status;receiptConfidence=outcome.confidence; } catch {receiptStatus="ocr_failed";}
      if(order.payment_mode==="live")try { const {notifyAdmins}=await import("@/lib/notify-admins.server"); await notifyAdmins({title:"New DuitNow receipt to review",body:"A store order is awaiting verification.",url:"/admin/payments",dedupeKey:"duitnow-proof:"+paymentId,event:"payment_to_review",source:"orders.duitnow_proof"}); } catch { /* committed receipt must remain recoverable */ }
    }
    let whatsappNumber:string|null=null;
    if(order.payment_mode==="live"&&!data.reconcile_only&&verified.created)try {const {data:dep}=await supabaseAdmin.from("store_deployment").select("whatsapp_order_number").eq("id",true).maybeSingle();whatsappNumber=dep?.whatsapp_order_number??null;}catch { /* contact is optional after commit */ }
    return {ok:true as const,payment_id:paymentId,order_id:order.id,actor_id:userId,receipt_path:data.receipt_path,receipt_status:receiptStatus,receipt_confidence:receiptConfidence,whatsapp_number:whatsappNumber,created:verified.created,payment_status:verified.payment_status,order_status:verified.order_status};
  });

const WhatsAppOrderClaimSchema = z
  .object({
    order_id: z.string().uuid(),
    guest_token: z.string().uuid().optional(),
    ...checkoutPaymentBindingSchema,
  })
  .strict();

export const submitWhatsAppOrderClaim = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof WhatsAppOrderClaimSchema>) => {
    const parsed = WhatsAppOrderClaimSchema.safeParse(d);
    if (!parsed.success) {
      throw new Error(`[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid WhatsApp order claim"} — check order_id`);
    }
    return parsed.data;
  })
  .handler(async ({ data }) => {
    let callerUserId: string | null = null;
    try {
      const authHeader = getRequest()?.headers?.get("authorization") ?? "";
      if (authHeader.startsWith("Bearer ") && process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY) {
        const token = authHeader.slice(7).trim();
        if (token) {
          const { createClient } = await import("@supabase/supabase-js");
          const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
          });
          const { data: claimsData } = await sb.auth.getClaims(token);
          if (claimsData?.claims?.sub) callerUserId = String(claimsData.claims.sub);
        }
      }
    } catch (authErr) {
      console.warn("[submitWhatsAppOrderClaim] optional auth resolution failed", (authErr as Error).message);
    }

    const { data: order, error: orderErr } = await (supabaseAdmin as any)
      .from("orders")
      .select("id, user_id, total_cents, currency, status, guest_token, guest_expires_at, reservation_expires_at, reservation_released, commerce_quote, payment_mode")
      .eq("id", data.order_id)
      .maybeSingle();
    if (orderErr || !order) throw new Error("[order_not_found] Order not found — refresh and retry");

    const isOwner = Boolean(callerUserId && order.user_id && order.user_id === callerUserId);
    const isGuest = Boolean(
      !order.user_id &&
        data.guest_token &&
        order.guest_token &&
        String(order.guest_token) === data.guest_token &&
        order.guest_expires_at && new Date(String(order.guest_expires_at)).getTime() > Date.now(),
    );
    if (!isOwner && !isGuest) {
      throw new Error("[forbidden] You do not have access to this order — sign in or use your receipt link");
    }
    if (order.status === "paid") {
      throw new Error("[already_paid] Order is already paid — view your confirmation");
    }

    const { assertOrderRailAllowed } = await import("@/lib/payment-rails.server");
    const { domain } = await assertOrderRailAllowed(String(order.id), "whatsapp");
    let verifiedQuoteHash: string | null = null;
    if (domain === "store") {
      if(hasCheckoutPaymentBinding(data)&&data.expected_mode!==order.payment_mode)throw Error("checkout_payment_binding_changed");
      assertQuotedStoreManualPaymentMode(order.payment_mode);
      if (!["pending", "pending_review"].includes(order.status)) {
        throw new Error("[order_not_payable] This order can no longer be paid");
      }
      const { requirePayableQuote } = await import("@/lib/commerce-payment.server");
      // The RPC locks and rechecks the real status and verified quote hash.
      const quote = await requirePayableQuote({ ...order, status: "pending" });
      verifiedQuoteHash = quote.quote_hash;
    }

    // Resolve the contact before the transaction: a response must not claim a
    // usable WhatsApp checkout when its configured contact is unavailable.
    const simulation = domain==="store"&&order.payment_mode==="sandbox";
    let whatsappNumber:string|null=null;
    if(!simulation){
      const { data: ppm, error: contactError } = await supabaseAdmin
        .from("public_payment_methods").select("whatsapp_number").eq("id", 1).maybeSingle();
      whatsappNumber = typeof ppm?.whatsapp_number === "string" ? ppm.whatsapp_number.trim() : null;
      if (contactError || !whatsappNumber) throw new Error("[whatsapp_unavailable] WhatsApp contact could not be loaded — choose another payment method");
    }

    type ServiceRpc = (name: string, args: Record<string, unknown>) => PromiseLike<{
      data: unknown; error: { code?: string; message: string } | null;
    }>;
    const rpc = (supabaseAdmin as unknown as {rpc:ServiceRpc}).rpc.bind(supabaseAdmin);
    const { data: claim, error: claimError } = domain==="store"
      ? await rpc(hasCheckoutPaymentBinding(data)?"claim_store_manual_payment_v2":"claim_store_manual_payment_v1",{
          p_order_id:order.id,p_actor:isGuest?null:callerUserId,p_guest_token:isGuest?data.guest_token??null:null,
          p_rail:"whatsapp",p_path:null,p_quote_hash:verifiedQuoteHash,p_allow_create:true,...(hasCheckoutPaymentBinding(data)?{p_mode:data.expected_mode,p_revision:data.payment_revision}:{}),
        })
      : await rpc("claim_whatsapp_order", {
          _order_id: order.id,
          _caller_user_id: callerUserId,
          _guest_token: data.guest_token ?? null,
          _verified_quote_hash: verifiedQuoteHash,
        });
    if (claimError) {
      if (["42883", "PGRST202"].includes(String(claimError.code ?? ""))) {
        throw new Error("[feature_pending_migration] WhatsApp checkout is not available yet");
      }
      if (String(claimError.message ?? "").includes("hitpay_attempt_exists")) {
        throw new Error("[payment_attempt_exists] A HitPay payment was already started. Choose HitPay to reopen it if available, or check your order before continuing.");
      }
      if (String(claimError.message ?? "").includes("payment_reconciliation_required")) {
        throw new Error("[payment_in_progress] Another payment is already recorded. Check your order before continuing.");
      }
      throw new Error(`[whatsapp_claim_failed] ${claimError.message} — check your order before retrying`);
    }
    if (!claim || typeof claim !== "object" || !("payment_id" in claim) || !("created" in claim) ||
        typeof claim.payment_id !== "string" || typeof claim.created !== "boolean") {
      throw new Error("[whatsapp_claim_failed] Claim result unavailable — check your order before retrying");
    }

    if (claim.created&&!simulation) try {
      const { notifyAdmins } = await import("@/lib/notify-admins.server");
      await notifyAdmins({
        title: "New WhatsApp order to review",
        body: `Order ${String(order.id).slice(0, 8)} is awaiting WhatsApp payment confirmation.`,
        url: "/admin/payments",
        dedupeKey: `whatsapp_order_claim:${order.id}`,
        event: "payment_to_review",
        source: "orders.whatsapp_claim",
      });
    } catch (notifyErr) {
      // The claim is already committed; notification failure must not imply rollback.
      console.warn("[submitWhatsAppOrderClaim] claim saved, notification failed", (notifyErr as Error).message);
    }

    return {
      ok: true as const,
      payment_id: claim.payment_id,
      whatsapp_number: whatsappNumber,
      created: claim.created,
    };
  });

const RevealLicenseCodeSchema = z.object({
  entitlement_id: z.string().uuid(),
  guest_token: z.string().uuid().optional(),
}).strict();

const ListLicenseItemsSchema = z.object({
  order_id: z.string().uuid(),
  guest_token: z.string().uuid().optional(),
}).strict();

const LicenseItemSchema = z.object({
  entitlement_id: z.string().uuid(),
  title: z.string(),
  status: z.enum(["active", "awaiting_code"]),
}).strict();

const LicenseRevealSchema = z.object({
  ok: z.literal(true),
  status: z.enum(["active", "awaiting_code"]),
  license_code: z.string().nullable(),
  license_codes: z.array(z.string().min(1)),
  required_count: z.number().int().positive(),
  allocated_count: z.number().int().nonnegative(),
}).strict();

async function verifiedLicenseCaller(): Promise<string | null> {
  try {
    const authHeader = getRequest()?.headers?.get("authorization") ?? "";
    if (!authHeader.startsWith("Bearer ") || !process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    const { createClient } = await import("@supabase/supabase-js");
    const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await sb.auth.getClaims(token);
    if (error) return null;
    const parsed = z.string().uuid().safeParse(data?.claims?.sub);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const listOrderLicenseItems = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof ListLicenseItemsSchema>) => ListLicenseItemsSchema.parse(d))
  .handler(async ({ data }) => {
    const callerUserId = await verifiedLicenseCaller();
    if (!callerUserId && !data.guest_token) throw new Error("[forbidden] Sign in or use your receipt link");
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    if (!checkRateLimit("license-items:" + data.order_id, { limit: 20, windowMs: 60_000 }).ok) {
      throw new Error("[license_items_unavailable] Please wait and retry");
    }
    const { data: result, error } = await (supabaseAdmin as any).rpc("list_order_license_items", {
      p_order_id: data.order_id,
      p_caller_user_id: callerUserId,
      p_guest_token: data.guest_token ?? null,
    });
    if (error) throw new Error("[license_items_unavailable] Could not load license details — retry");
    if (!result?.ok) throw new Error("[forbidden] Sign in or use your receipt link");
    const parsed = z.array(LicenseItemSchema).safeParse(result.items);
    if (!parsed.success) throw new Error("[license_items_unavailable] Could not load license details — retry");
    return { items: parsed.data };
  });

export const revealOrderLicenseCode = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof RevealLicenseCodeSchema>) => RevealLicenseCodeSchema.parse(d))
  .handler(async ({ data }) => {
    const callerUserId = await verifiedLicenseCaller();
    if (!callerUserId && !data.guest_token) throw new Error("[forbidden] Sign in or use your receipt link");
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    if (!checkRateLimit("license-reveal:" + data.entitlement_id, { limit: 20, windowMs: 60_000 }).ok) {
      throw new Error("[license_reveal_unavailable] Please wait and retry");
    }
    const { data: result, error } = await (supabaseAdmin as any).rpc("reveal_product_license_code", {
      p_entitlement_id: data.entitlement_id,
      p_caller_user_id: callerUserId,
      p_guest_token: data.guest_token ?? null,
    });
    if (error) throw new Error("[license_reveal_unavailable] Could not load license codes — retry");
    if (!result?.ok) throw new Error("[license_reveal_unavailable] License access is unavailable — sign in or contact support");
    const parsed = LicenseRevealSchema.safeParse(result);
    if (!parsed.success) throw new Error("[license_reveal_unavailable] Could not verify license codes — contact support");
    const value = parsed.data;
    const invalid = value.allocated_count > value.required_count ||
      (value.status === "active" && (
        value.allocated_count !== value.required_count ||
        value.license_codes.length !== value.required_count ||
        value.license_code !== value.license_codes[0] ||
        new Set(value.license_codes).size !== value.license_codes.length
      )) ||
      (value.status === "awaiting_code" && (
        value.allocated_count >= value.required_count ||
        value.license_code !== null ||
        value.license_codes.length !== 0
      ));
    if (invalid) throw new Error("[license_reveal_unavailable] Could not verify license codes — contact support");
    return {
      status: value.status,
      license_code: value.license_code,
      license_codes: value.license_codes,
      required_count: value.required_count,
      allocated_count: value.allocated_count,
    };
  });

export const startHitpayCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: {order_id:string;checkout_request:MemberCheckoutCreationRequest}) =>
    parseMemberCheckoutPayment(d))
  .handler(async ({ data, context }) => {
    const { userId, claims } = context as any;
    const {authorizeCheckoutPaymentReplay}=await import("@/lib/commerce-order.server");
    const order=await authorizeCheckoutPaymentReplay({actor:userId,orderId:data.order_id,request:data.checkout_request});
    const email = (claims?.email as string | undefined) ??
      (await supabaseAdmin.auth.admin.getUserById(userId)).data.user?.email ?? "";
    const { startQuotedStorePayment } = await import("@/lib/commerce-payment.server");
    const origin = resolveAppOrigin();
    return startQuotedStorePayment(order, email, `${origin}/checkout/success?order_id=${order.id}`,data);
  });

/**
 * R140: Count the signed-in customer's unpaid orders waiting for payment or
 * review (`pending` within 24h hold or `pending_review`, excluding `free`),
 * filtered to orders newer than `profiles_private.orders_waiting_seen_at`.
 */
export const getMyWaitingPaymentOrdersCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    let seenAt: string | null = null;
    try {
      const { data: priv, error: privErr } = await (supabaseAdmin as any)
        .from("profiles_private")
        .select("orders_waiting_seen_at")
        .eq("id", userId)
        .maybeSingle();
      if (!privErr && priv?.orders_waiting_seen_at) {
        seenAt = String(priv.orders_waiting_seen_at);
      }
    } catch {
      // Column not yet migrated — default to null.
    }

    const holdCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    let query = supabaseAdmin
      .from("orders")
      .select("id, status, created_at, payment_mode, total_cents")
      .eq("user_id", userId)
      .in("status", ["pending", "pending_review"])
      .or("payment_mode.is.null,payment_mode.neq.free")
      .gt("total_cents", 0)
      .order("created_at", { ascending: false })
      .limit(50);

    if (seenAt) {
      query = query.gt("created_at", seenAt);
    }

    const { data: rows, error } = await query;
    if (error || !Array.isArray(rows)) return { count: 0 };

    const active = rows.filter((row: any) => {
      if (row.status === "pending_review") return true;
      return String(row.created_at ?? "") >= holdCutoff;
    });
    return { count: active.length };
  });

/**
 * R140: Clear the signed-in customer's Store "Orders" waiting-payment bubble
 * by recording `profiles_private.orders_waiting_seen_at = now()`.
 */
export const markMyWaitingPaymentOrdersSeen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId } = context as any;
    try {
      await (supabaseAdmin as any)
        .from("profiles_private")
        .update({ orders_waiting_seen_at: new Date().toISOString() })
        .eq("id", userId);
    } catch {
      // Graceful no-op if migration not yet applied.
    }
    return { ok: true };
  });
