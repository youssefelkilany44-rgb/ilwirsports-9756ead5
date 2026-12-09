import { postcodeValidationMessage } from "@/lib/store-shipping";
import {bindCheckoutCreation,assertCheckoutCreationReceipt,assertCheckoutTerminalReceipt,parseCheckoutRecovery,verifyCreationRequest,verifyCheckoutCart,type CreationBinding,type RecoveryBinding,type CheckoutRecoveryResult,type CheckoutCartSnapshot} from "@/lib/store/checkout-creation-binding.server";
import {isClosedIsolatedTestOrder} from "@/lib/store/checkout-closed-test";
import {parseCheckoutJourneyReply,type CheckoutJourneyReply} from "@/lib/store/checkout-recovery-contract";
import type {Database} from "@/integrations/supabase/types";
import type {HashedCommerceQuote} from "@/lib/commerce-quote";
import { resolveCommerceQuote, type QuoteRequest } from "@/lib/commerce-quote.server";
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

type SavedOrder=Database["public"]["Tables"]["orders"]["Row"] & {commerce_quote:HashedCommerceQuote;guest_token:string|null;creation_request_id:string;creation_created:boolean};
type CreationRpc=(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
export class CheckoutCreationTerminalError extends Error {
 constructor(readonly state:"expired"|"linked"){
  super(state==="expired"?"Checkout was recorded; its guest access expired. Contact support.":"Checkout was recorded and linked to an account. Sign in to view Orders.");
  this.name="CheckoutCreationTerminalError";
 }
}
export async function readCheckoutCreation(binding:RecoveryBinding):Promise<CheckoutRecoveryResult>{
 const unavailable={state:"unavailable" as const,request_id:binding.p_request_id};
 if(binding.p_request_hash!==null)return unavailable;
 try{
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const rpc=supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as CreationRpc;
  const {data,error}=await rpc("recover_store_checkout_creation_v1",binding);
  if(error)return unavailable;
  return parseCheckoutRecovery(data,binding);
 }catch{return unavailable;}
}
/** Resume the exact original request only after server-side proof; this read
 * cannot create an order or initiate a payment. The original guest secret is
 * already held by the caller and is never persisted in the resume body. */
export async function readCheckoutJourney(binding:RecoveryBinding,creationSecret?:string):Promise<CheckoutJourneyReply>{
 const unavailable:CheckoutJourneyReply={receipt:{state:"unavailable",request_id:binding.p_request_id},disposition:"recorded",original_request:null};
 if(binding.p_request_hash!==null)return unavailable;
 try{
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const rpc=supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as CreationRpc;
  const {data,error}=await rpc("recover_store_checkout_journey_v1",binding);
  if(error||!data||typeof data!=="object"||Array.isArray(data)||Object.keys(data).sort().join(",")!=="body_text,disposition,proof")return unavailable;
  const row=data as Record<string,unknown>;
  const receipt=parseCheckoutRecovery(row.proof,binding);
  let original_request:unknown=null;
  if(row.disposition==="resume"){
   if(typeof row.body_text!=="string")return unavailable;
   const body=JSON.parse(row.body_text);
   if(!body||typeof body!=="object"||Array.isArray(body))return unavailable;
   original_request={...body,creation_request_id:binding.p_request_id,...(binding.p_actor===null?{creation_secret:creationSecret}:{})};
  }else if(row.body_text!==null)return unavailable;
  let disposition=row.disposition;
  // The creation RPC deliberately retains historical proof when ANY payment
  // row exists. A released, isolated Sandbox order is not a live payment
  // obligation and must not pin the browser to a closed purchase forever.
  // This read never cancels an attempt, marks a payment failed or grants access.
  if(disposition==="recorded"&&receipt.state==="ready"&&receipt.payment_mode==="sandbox"){
   const [order,mark,attempts]=await Promise.all([
    supabaseAdmin.from("orders").select("id,user_id,status,payment_mode,reservation_released,total_cents,currency").eq("id",receipt.order_id).maybeSingle(),
    rpc("is_store_sandbox_simulation_v1",{_order_id:receipt.order_id}),
    supabaseAdmin.from("store_payment_attempts").select("mode").eq("order_id",receipt.order_id),
   ]);
   if(!order.error&&!mark.error&&!attempts.error&&isClosedIsolatedTestOrder(receipt,binding.p_actor,order.data,mark.data,attempts.data?.map(a=>a.mode)??null))
    disposition="closed_test";
  }
  return parseCheckoutJourneyReply({receipt,disposition,original_request},{requestId:binding.p_request_id,quoteHash:binding.p_quote_hash,guest:binding.p_actor===null,creationSecret});
 }catch{return unavailable;}
}
function rejectTerminal(raw:unknown,binding:CreationBinding){
 const terminal=assertCheckoutTerminalReceipt(raw,binding);
 if(terminal)throw new CheckoutCreationTerminalError(terminal.state);
}
export async function recoverQuotedOrder(binding:CreationBinding,request:Record<string,unknown>):Promise<SavedOrder|null>{
  verifyCreationRequest(binding,request);
  const {supabaseAdmin}=await import("@/integrations/supabase/client.server");
  const rpc=supabaseAdmin.rpc.bind(supabaseAdmin) as unknown as CreationRpc;
  const {data,error}=await rpc("recover_store_checkout_creation_v1",binding);
  if(error)throw new Error("Checkout recovery unavailable. Do not start another checkout.");
  if(data===null)return null;
  rejectTerminal(data,binding);
  const receipt=assertCheckoutCreationReceipt(data,binding,"lookup");
  return {...receipt.order,creation_request_id:binding.p_request_id,creation_created:false} as SavedOrder;
}

/** Payment start is a separate exact-request replay, not proof recovery.
 * No new order, cart read/write, quote recalculation or provider call here. */
export async function replayExistingCheckout(input:{
 actor:string|null;orderId:string;request:Record<string,unknown>
}):Promise<SavedOrder>{
 const {actor,orderId,request}=input;
 if(!request||typeof request!=="object"||Array.isArray(request)||typeof orderId!=="string")
   throw Error("checkout_exact_payment_replay_required");
 const identity={creation_request_id:request.creation_request_id as string,
   ...(actor===null?{creation_secret:request.creation_secret as string}:{})};
 const binding=bindCheckoutCreation(identity,actor,request);
 const order=await recoverQuotedOrder(binding,request);
 if(!order||order.id!==orderId||order.user_id!==actor)throw Error("checkout_exact_payment_replay_required");
 return order;
}
export async function authorizeCheckoutPaymentReplay(input:{
 actor:string|null;orderId:string;guestToken?:string;request:Record<string,unknown>
}):Promise<SavedOrder>{
 const {actor,guestToken}=input;
 if(actor===null?typeof guestToken!=="string":guestToken!==undefined)throw Error("checkout_exact_payment_replay_required");
 const order=await replayExistingCheckout(input);
 if(actor===null&&order.guest_token!==guestToken)throw Error("checkout_exact_payment_replay_required");
 return order;
}

/** One writer for guest and member orders; all money comes from the server quote. */
export async function createQuotedOrder(input: OrderInput, userId: string | null, guestEmail: string|undefined, binding:CreationBinding, request:Record<string,unknown>, cart:CheckoutCartSnapshot|null):Promise<SavedOrder> {
  if(!binding||binding.p_actor!==userId||binding.p_quote_hash!==input.expected_quote_hash)throw new Error("Checkout creation identity unavailable");
  const requestText=verifyCreationRequest(binding,request);
  const prior=await recoverQuotedOrder(binding,request);
  if(prior)return prior;
  const cartSnapshot=verifyCheckoutCart(cart,userId);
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
    const ok = !postcodeValidationMessage(quote.shipping_region, input.shipping_postcode);
    if (!ok) {
      throw new Error(
        "Your postcode does not match the selected country. Check both — the parcel cannot deliver otherwise.",
      );
    }
  }
  if (!userId && !guestEmail) throw new Error("An email address is required.");
  const { data: variants, error: variantError } = await client.from("product_variants")
    .select("id, size, color, products:product_id(title, store_slug), product_packages:package_id(code, title, included_items, campaign_eligible)")
    .in("id", [...new Set(quote.lines.map((line) => line.variant_id))]);
  if (variantError || variants?.length !== new Set(quote.lines.map((line) => line.variant_id)).size) {
    throw new Error("Order items could not be confirmed.");
  }
  const byId = new Map((variants as any[]).map((variant) => [variant.id, variant]));
  const orderStoreSlugs = new Set((variants as any[]).map((v) => (v?.products?.store_slug as string | undefined) ?? "ilwir"));
  if (orderStoreSlugs.size > 1) throw new Error("CROSS_STORE_CART_NOT_ALLOWED");
  const orderStoreSlug = [...orderStoreSlugs][0] ?? "ilwir";
  // The environment this order is created in (C2-05). Read once, so the stamp and the analytics agree.
  const { mode: orderPaymentMode } = await resolveHitpayCurrentMode();
  const orderSnapshot={
    user_id: userId, status: "pending", currency: quote.currency, payment_mode: orderPaymentMode,
    store_slug: orderStoreSlug,
    shipping_name: input.shipping_name, shipping_phone: input.shipping_phone,
    shipping_address: physical ? input.shipping_address : null,
    shipping_city: physical ? input.shipping_city : null,
    shipping_postcode: physical ? input.shipping_postcode : null,
    shipping_country: quote.shipping_region ?? "MY", notes: input.notes ?? null,
    guest_email: guestEmail ?? null,
    member_tier_snapshot: quote.membership_snapshot.tier,
    // The rate the quote charged, so the order's own record and the totals
    // trigger agree with the money. Without it the column stayed 0 and any
    // item change recomputed the member discount as zero.
    member_discount_pct: memberStoreDiscountPercent(quote.membership_snapshot.tier),
    gwp_offer_id: quote.lines.find((line) => line.gift_offer_id)?.gift_offer_id ?? null,
  };
  const itemSnapshots=quote.lines.map((line) => {
      const variant = byId.get(line.variant_id)!;
      return {
        variant_id: line.variant_id, quantity: line.quantity,
        line_key: line.line_key ?? "",
        customer_input_snapshot: line.customization ?? null,
        unit_price_cents: line.unit_price_cents,
        product_title: `${line.gift_offer_id ? "Free gift: " : ""}${variant.products?.title ?? ""}`,
        variant_label: [variant.product_packages?.title, variant.size, variant.color].filter(Boolean).join(" / ") || null,
        package_snapshot: variant.product_packages ?? null,
      };
    });
  const rpc=client.rpc.bind(client) as unknown as CreationRpc;
  const {data:raw,error}=await rpc("create_store_checkout_once_v2",{
    ...binding,p_request_text:requestText,p_order:orderSnapshot,p_items:itemSnapshots,p_quote:quote,
    p_cart:cartSnapshot?.id??null,p_cart_items:cartSnapshot?.items??[],
  });
  if(error||!raw||typeof raw!=="object")throw new Error("Checkout creation could not be confirmed. Recover the same attempt before retrying.");
  rejectTerminal(raw,binding);
  const receipt=assertCheckoutCreationReceipt(raw,binding,"create");
  const saved={...receipt.order,creation_request_id:binding.p_request_id,creation_created:receipt.created} as SavedOrder;
  if(!receipt.created)return saved;
  // R166 + R170: Persist validated first-party ad attribution & immutable FX snapshot post-RPC
  try {
    const { sanitizeCommerceAttribution } = await import("@/lib/commerce-attribution");
    const attr = sanitizeCommerceAttribution((input as any)?.attribution);
    const postPatch: Record<string, unknown> = {};
    if (orderStoreSlug !== "ilwir") postPatch.store_slug = orderStoreSlug;
    if (attr) postPatch.attribution = attr;
    if (quote.base_currency) postPatch.base_currency = quote.base_currency;
    if (typeof quote.fx_rate_snapshot === "number" && Number.isFinite(quote.fx_rate_snapshot)) {
      postPatch.fx_rate_snapshot = quote.fx_rate_snapshot;
    }
    if (Object.keys(postPatch).length > 0) {
      await (client as any)
        .from("orders")
        .update(postPatch)
        .eq("id", saved.id);
    }
  } catch {
    // Non-fatal: never block order creation on post-RPC metadata persistence
  }
  try {
    const { recordStoreEvent } = await import("@/lib/store-events.server");
    await recordStoreEvent({ event: "checkout_start", order_id: saved.id, user_id: userId,
      amount_cents: quote.grand_total_cents, currency: quote.currency,
      mode: orderPaymentMode === "sandbox" ? "preview" : "live", event_id: saved.id });
  } catch {
    console.warn("[commerce] Checkout analytics requires retry", saved.id);
  }
  return saved;
}
