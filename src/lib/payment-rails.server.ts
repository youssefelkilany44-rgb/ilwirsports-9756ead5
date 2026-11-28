import {railsForQuotedOrderMode} from "@/lib/store/order-effect-mode";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  PAYMENT_RAILS,
  HITPAY_ONLY_LOCKED_DOMAINS,
  type PaymentDomain,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";
import * as hitpayRuntime from "@/lib/hitpay-runtime.server";
import { resolveCapabilities } from "@/lib/product-capabilities";
import { lineDelivery } from "@/lib/store/order-fulfilment";

function checkRailEnabled(settings:Awaited<ReturnType<typeof hitpayRuntime.resolvePaymentRailSettings>>,domain:PaymentDomain,rail:PaymentRail):boolean {
  return hitpayRuntime.railEnabled(settings,domain,rail);
}
async function loadRailSettings(){return hitpayRuntime.resolvePaymentRailSettings();}

export const CheckoutDomainSchema = z.enum([
  "store",
  "memberships",
  "boosts",
  "flex_league",
  "team_league",
]);
export type CheckoutDomain = z.infer<typeof CheckoutDomainSchema>;

export const CheckoutItemSchema = z
  .object({
    product_id: z.string().uuid().optional(),
    variant_id: z.string().uuid().optional(),
    quantity: z.number().int().min(1).max(100).default(1),
  })
  .strict();

export const ResolveCheckoutRailsInputSchema = z
  .object({
    domain: CheckoutDomainSchema,
    items: z.array(CheckoutItemSchema).max(50).optional().default([]),
  })
  .strict();

export type ResolveCheckoutRailsInput = z.input<typeof ResolveCheckoutRailsInputSchema>;

export type CheckoutLimitingItem = {
  product_id: string;
  title: string;
  rails: PaymentRail[];
};

export type ResolvedCheckoutRails = {
  /** Rails that are authorized to initiate checkout right now (never display-only). */
  rails: PaymentRail[];
  /** Product + global/domain selections, regardless of transaction readiness.
   * Storefront informational UI only. NEVER use this for a payment decision. */
  selected_rails?: PaymentRail[];
  limited_by: CheckoutLimitingItem[];
  free: boolean;
  /** Existing payment environment differs from the global environment. Never authorizes a rail. */
  hold_reason?: "mode_changed";
};

function parseProductRails(
  raw: unknown,
  boost: boolean,
): Record<PaymentRail, boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("[rail_resolution_failed] Product payment methods are unavailable — refresh checkout");
  }
  const rec = raw as Record<string, unknown>;
  if (Object.keys(rec).length!==3 || typeof rec.hitpay !== "boolean" || typeof rec.whatsapp !== "boolean" || typeof rec.duitnow !== "boolean") {
    throw new Error("[rail_resolution_failed] Product payment methods are invalid — refresh checkout");
  }
  // Preserve historical paid quote semantics; new locked writes are guarded in SQL.
  if (boost) return { hitpay:rec.hitpay,whatsapp:false,duitnow:false };
  return {
    hitpay: rec.hitpay,
    whatsapp: rec.whatsapp,
    duitnow: rec.duitnow,
  };
}

/**
 * Spec 028 T102 + T112 (Amendments A1 & A2):
 * Server-side effective payment rail resolver.
 * - `memberships` and `boosts` are locked to HitPay only (D8 narrowed in A2).
 * - `flex_league` and `team_league` use standalone domain switches across all 3 rails (A2).
 * - `store` intersects global ready ∩ `domain_rules.store` ∩ each paid item's `products.payment_rails`.
 * - Free carts (`total === 0` with ≥ 1 item) return `{ rails: [], limited_by: [], free: true }` (D13).
 */
async function resolveCheckoutRailsInternal(
  rawInput: ResolveCheckoutRailsInput,
  trustedOrderLines?: readonly { unitPriceCents: number; boost: boolean }[],
  trustedOrderMode?: unknown,
): Promise<ResolvedCheckoutRails> {
  const parsed = ResolveCheckoutRailsInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new Error(
      `[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid checkout rail input"} — pass { domain, items }`,
    );
  }
  const { domain, items } = parsed.data;
  if (trustedOrderLines && trustedOrderLines.length !== items.length) {
    throw new Error("[rail_resolution_failed] Order prices are unavailable — refresh checkout");
  }
  const settings = await loadRailSettings();
  const modeChanged = trustedOrderMode !== undefined && settings.mode !== undefined && trustedOrderMode !== settings.mode;

  if ((HITPAY_ONLY_LOCKED_DOMAINS as readonly string[]).includes(domain)) {
    return {
      rails: checkRailEnabled(settings,domain,"hitpay") ? ["hitpay"] : [],
      limited_by: [],
      free: false,
    };
  }

  if (domain === "flex_league" || domain === "team_league") {
    return {
      rails: PAYMENT_RAILS.filter((r) => checkRailEnabled(settings, domain, r)),
      limited_by: [],
      free: false,
    };
  }

  // Domain === "store"
  const storeBaseRails = PAYMENT_RAILS.filter((r) => checkRailEnabled(settings, "store", r));
  // Merchant preferences are not transaction authorization. Preserve a separate,
  // server-computed, read-only display intersection when checkout is not ready,
  // so Sandbox/Live never erases the product's selected methods from its PDP.
  // The checkout path below continues to use storeBaseRails exclusively.
  const storeSelectedRails = PAYMENT_RAILS.filter((r) => {
    const enabled = r === "hitpay" ? settings.hitpayEnabled
      : r === "whatsapp" ? settings.whatsappEnabled : settings.duitnowEnabled;
    return enabled === true && settings.domainRules.store?.[r] === true;
  });
  if (items.length === 0) {
    return { rails: storeBaseRails, limited_by: [], free: false };
  }

  const variantIds = Array.from(
    new Set(items.map((i) => i.variant_id).filter((v): v is string => Boolean(v))),
  );
  const directProductIds = new Set(
    items.map((i) => i.product_id).filter((v): v is string => Boolean(v)),
  );
  const variantPriceMap = new Map<string, { productId: string; priceCents: number | null }>();

  if (variantIds.length > 0) {
    const { data: variants, error } = await supabaseAdmin
      .from("product_variants")
      .select("id, product_id, price_cents")
      .in("id", variantIds);
    if (error) throw new Error(`[rail_resolution_failed] ${error.message} — retry checkout`);
    for (const v of variants ?? []) {
      if (v?.id && v?.product_id) {
        directProductIds.add(String(v.product_id));
        variantPriceMap.set(String(v.id), {
          productId: String(v.product_id),
          priceCents: typeof v.price_cents === "number" ? v.price_cents : null,
        });
      }
    }
    if (variantIds.some((id) => !variantPriceMap.has(id))) {
      throw new Error("[rail_resolution_failed] An order variant is unavailable — refresh checkout");
    }
  }

  const allProductIds = Array.from(directProductIds);
  if (allProductIds.length === 0) {
    throw new Error("[rail_resolution_failed] An order item has no product — refresh checkout");
  }

  const withRails = await supabaseAdmin
    .from("products")
    .select("id, title, price_cents, product_kind, payment_rails, delivery_method, fulfillment_type, inventory_policy, billing_model, payment_policy, preorder")
    .in("id", allProductIds);
  if (withRails.error) {
    throw new Error(`[rail_resolution_failed] ${withRails.error.message} — retry checkout`);
  }
  const productRows = withRails.data ?? [];

  const productById = new Map(productRows.map((p) => [p.id, p]));
  for (const p of productRows) {
    const capabilities = resolveCapabilities(p.product_kind, {
      delivery_method: p.delivery_method, fulfillment_type: p.fulfillment_type,
      inventory_policy: p.inventory_policy, billing_model: p.billing_model,
      payment_policy: p.payment_policy, preorder: p.preorder,
    });
    if (!capabilities.supported || capabilities.refused) {
      throw new Error("[rail_resolution_failed] Product delivery is unavailable — refresh checkout");
    }
  }

  let totalCents = 0;
  const paidProductIds = new Set<string>();
  const paidBoostProductIds = new Set<string>();
  for (const [index, line] of items.entries()) {
    const vInfo = line.variant_id ? variantPriceMap.get(line.variant_id) : undefined;
    const pid = line.product_id ?? vInfo?.productId;
    if (!pid || (vInfo && line.product_id && line.product_id !== vInfo.productId)) {
      throw new Error("[rail_resolution_failed] An order item has an invalid product — refresh checkout");
    }
    const prod = productById.get(pid);
    if (!prod) throw new Error("[rail_resolution_failed] An order product is unavailable — refresh checkout");
    const unitCents = trustedOrderLines
      ? trustedOrderLines[index].unitPriceCents
      : vInfo?.priceCents != null ? vInfo.priceCents : Number(prod.price_cents);
    if (!Number.isSafeInteger(unitCents) || unitCents < 0 ||
        (!trustedOrderLines && prod.price_cents == null && vInfo?.priceCents == null)) {
      throw new Error("[rail_resolution_failed] An order item price is unavailable — refresh checkout");
    }
    const lineCents = unitCents * line.quantity;
    totalCents += lineCents;
    if (unitCents > 0) {
      paidProductIds.add(pid);
      if (trustedOrderLines?.[index].boost) paidBoostProductIds.add(pid);
    }
  }

  if (totalCents === 0 && productById.size > 0) {
    return { rails: [], limited_by: [], free: true };
  }

  let intersection = [...storeBaseRails];
  let selectedIntersection = [...storeSelectedRails];
  const limited_by: CheckoutLimitingItem[] = [];

  for (const pid of paidProductIds) {
    const prod = productById.get(pid);
    if (!prod) continue;
    const capabilities = resolveCapabilities(prod.product_kind, {
      delivery_method: prod.delivery_method, fulfillment_type: prod.fulfillment_type,
      inventory_policy: prod.inventory_policy, billing_model: prod.billing_model,
      payment_policy: prod.payment_policy, preorder: prod.preorder,
    });
    const boost = trustedOrderLines ? paidBoostProductIds.has(pid) : capabilities.deliveryMethod === "account_unlock";
    const flags = parseProductRails(prod.payment_rails, boost);
    const itemAllowed = PAYMENT_RAILS.filter((r) => flags[r]);
    const restrictsStore = storeBaseRails.some((r) => !flags[r]);
    if (restrictsStore) {
      limited_by.push({
        product_id: pid,
        title: String(prod.title ?? "Product"),
        rails: itemAllowed,
      });
    }
    intersection = intersection.filter((r) => flags[r] && (!boost || (r==="hitpay" && checkRailEnabled(settings,"boosts",r))));
    selectedIntersection = selectedIntersection.filter((r) => flags[r] && (!boost || r === "hitpay"));
  }

  return {
    // A mode mismatch fences every new payment, not the merchant display preferences.
    rails: modeChanged ? [] : intersection,
    ...(modeChanged ? { hold_reason: "mode_changed" as const } : {}),
    selected_rails: selectedIntersection,
    limited_by,
    free: false,
  };
}

export async function resolveCheckoutRails(input: ResolveCheckoutRailsInput): Promise<ResolvedCheckoutRails> {
  return resolveCheckoutRailsInternal(input);
}

function assertResolvedRailAllowed(domain: CheckoutDomain, rail: PaymentRail, resolved: ResolvedCheckoutRails): void {
  if (resolved.free) {
    throw new Error("[rail_not_allowed_for_domain] Free items do not use a payment rail — claim the item directly");
  }
  if (domain === "store" && resolved.rails.length === 0 && resolved.limited_by.length > 0) {
    const titles = resolved.limited_by.map((l) => l.title).join(", ");
    throw new Error(`[no_common_payment_rail] Cart items (${titles}) do not share an enabled payment method — split your order to pay separately`);
  }
  if (!resolved.rails.includes(rail)) {
    if (rail === "duitnow") {
      throw new Error(`[rail_not_allowed_for_domain] DuitNow payments are currently disabled for ${domain} — choose another payment method`);
    }
    throw new Error(`[rail_not_allowed_for_domain] ${rail} is not available for ${domain} — choose an enabled payment method`);
  }
}

export async function assertCheckoutRailAllowed(input: {
  domain: CheckoutDomain;
  rail: PaymentRail;
  items?: Array<{ product_id?: string; variant_id?: string; quantity: number }>;
}): Promise<ResolvedCheckoutRails> {
  const resolved = await resolveCheckoutRails({
    domain: input.domain,
    items: input.items ?? [],
  });
  assertResolvedRailAllowed(input.domain, input.rail, resolved);
  return resolved;
}

/**
 * Inspects an existing `orders` row (`order_entitlements` + `order_items`) so
 * order-level payment endpoints (`startQuotedStorePayment`, `submitDuitNowProof`)
 * enforce the exact domain (`store` | `flex_league` | `team_league`) and item rails.
 */
export async function resolveOrderCheckoutRails(
  orderId: string,
): Promise<{ domain: CheckoutDomain; resolved: ResolvedCheckoutRails; orderPaymentMode?: string | null }> {
  const { data: order, error: orderError } = await supabaseAdmin.from("orders")
    .select("id,user_id,status,total_cents,currency,guest_expires_at,reservation_expires_at,reservation_released,commerce_quote,payment_mode")
    .eq("id", orderId).maybeSingle();
  if (orderError || !order) throw new Error("[rail_resolution_failed] Order is unavailable — refresh checkout");
  if (!["pending", "pending_review"].includes(order.status)) {
    throw new Error("[rail_resolution_failed] Order is no longer payable — check your order");
  }
  const { data: binding, error: bindingError } = await supabaseAdmin
    .from("order_entitlements")
    .select("kind,target_id,user_id,amount_cents,currency,state,competition_season_id,competition_league_id")
    .eq("order_id", orderId).maybeSingle();
  if (bindingError) throw new Error(`[rail_resolution_failed] ${bindingError.message} — retry checkout`);

  if (binding) {
    // An entitlement identifies a nonphysical competition order ONLY if the
    // order has zero merchandise lines. A historical/corrupt mixed order must
    // not bypass Store product rail restrictions via the Flex/League domain.
    // Exact count is required: missing, failed or capped item reads fail closed.
    const { count: merchandiseCount, error: merchandiseError } = await supabaseAdmin
      .from("order_items")
      .select("id", { count: "exact", head: true })
      .eq("order_id", orderId);
    if (merchandiseError || !Number.isSafeInteger(merchandiseCount) || merchandiseCount === null || merchandiseCount < 0) {
      throw new Error("[rail_resolution_failed] Entitlement item classification is unavailable — check your order");
    }
    if (merchandiseCount > 0) {
      throw new Error("[rail_resolution_failed] Mixed entitlement and merchandise orders require manual review — payment not started");
    }
    const expiry = order.reservation_expires_at ? Date.parse(order.reservation_expires_at) : NaN;
    if (!order.user_id || order.user_id !== binding.user_id || binding.state !== "pending" ||
        !Number.isSafeInteger(binding.amount_cents) || binding.amount_cents <= 0 ||
        order.total_cents !== binding.amount_cents || !order.currency ||
        order.currency.toUpperCase() !== binding.currency.toUpperCase() ||
        order.reservation_released || !Number.isFinite(expiry) || expiry <= Date.now()) {
      throw new Error("[rail_resolution_failed] Competition order cannot be verified — check your order");
    }
    if (binding.kind === "flex_entry") {
      const { data: season, error } = await supabaseAdmin.from("league_seasons").select("id,league_id")
        .eq("id", binding.target_id).maybeSingle();
      if (error || !season || season.id !== binding.competition_season_id || season.league_id !== binding.competition_league_id) {
        throw new Error("[rail_resolution_failed] Competition target is unavailable — check your order");
      }
      return { domain: "flex_league", resolved: await resolveCheckoutRails({ domain: "flex_league" }) };
    }
    if (binding.kind === "league_entry") {
      const { data: team, error } = await supabaseAdmin.from("league_teams")
        .select("id,season_id,captain_user_id,amount_cents,currency,status").eq("id", binding.target_id).maybeSingle();
      if (error || !team || team.captain_user_id !== binding.user_id || team.amount_cents !== binding.amount_cents ||
          team.season_id !== binding.competition_season_id || team.status !== "pending_payment" ||
          !team.currency || team.currency.toUpperCase() !== binding.currency.toUpperCase()) {
        throw new Error("[rail_resolution_failed] Competition target is unavailable — check your order");
      }
      const { data: season, error: seasonError } = await supabaseAdmin.from("league_seasons").select("league_id")
        .eq("id", team.season_id).maybeSingle();
      if (seasonError || !season || season.league_id !== binding.competition_league_id) {
        throw new Error("[rail_resolution_failed] Competition target is unavailable — check your order");
      }
      return { domain: "team_league", resolved: await resolveCheckoutRails({ domain: "team_league" }) };
    }
    if (binding.kind === "tournament_entry") {
      const { data: registration, error } = await supabaseAdmin.from("tournament_registrations")
        .select("id,user_id,amount_cents,status,cancelled_at").eq("id", binding.target_id).maybeSingle();
      if (error || !registration || registration.user_id !== binding.user_id ||
          registration.amount_cents !== binding.amount_cents || registration.status !== "pending_payment" || registration.cancelled_at != null) {
        throw new Error("[rail_resolution_failed] Competition target is unavailable — check your order");
      }
      return { domain: "team_league", resolved: await resolveCheckoutRails({ domain: "team_league" }) };
    }
    throw new Error("[rail_resolution_failed] Unsupported order entitlement");
  }

  // Only a verified, frozen quote gives order-item prices meaning. A shopper
  // can write pre-quote order items, so those rows alone are not authority.
  const { requirePayableQuote } = await import("@/lib/commerce-payment.server");
  const quote = await requirePayableQuote({ ...order, status: "pending" });
  const { data: orderItems, error: itemsError } = await supabaseAdmin
    .from("order_items").select("variant_id, line_key, quantity, unit_price_cents").eq("order_id", orderId);
  if (itemsError) throw new Error(`[rail_resolution_failed] ${itemsError.message} — retry checkout`);
  if (!Array.isArray(orderItems) || orderItems.length === 0 || orderItems.some(
    (item) => typeof item?.variant_id !== "string" || !Number.isInteger(item.quantity) || item.quantity < 1 ||
      !Number.isSafeInteger(item.unit_price_cents) || item.unit_price_cents < 0,
  )) throw new Error("[rail_resolution_failed] Order items are unavailable — refresh checkout");

  if (!Array.isArray(quote.lines) || quote.lines.length !== orderItems.length) {
    throw new Error("[rail_resolution_failed] Order quote items are unavailable — refresh checkout");
  }
  const quoteByLine = new Map(quote.lines.map((line) => [JSON.stringify([line.variant_id, line.line_key ?? ""]), line]));
  if (quoteByLine.size !== quote.lines.length) throw new Error("[rail_resolution_failed] Order quote items are ambiguous");
  const seen = new Set<string>();
  const items: Array<{ product_id: string; variant_id: string; quantity: number }> = [];
  const trusted: Array<{ unitPriceCents: number; boost: boolean }> = [];
  for (const item of orderItems) {
    const key = JSON.stringify([item.variant_id, item.line_key ?? ""]);
    const line = quoteByLine.get(key);
    if (seen.has(key) || !line || typeof line.product_id !== "string" || line.quantity !== item.quantity || line.unit_price_cents !== item.unit_price_cents) {
      throw new Error("[rail_resolution_failed] Order quote and items do not match — refresh checkout");
    }
    seen.add(key);
    const delivery = lineDelivery(line);
    if (delivery === "indeterminate") throw new Error("[rail_resolution_failed] Order delivery is unavailable — refresh checkout");
    items.push({ product_id: line.product_id, variant_id: item.variant_id, quantity: item.quantity });
    trusted.push({ unitPriceCents: item.unit_price_cents, boost: delivery === "account_unlock" });
  }
  const resolved = await resolveCheckoutRailsInternal({ domain: "store", items }, trusted, order.payment_mode);
  return { domain: "store", orderPaymentMode: order.payment_mode, resolved: { ...resolved, rails: railsForQuotedOrderMode(order.payment_mode, resolved.rails) } };
}

export async function assertOrderRailAllowed(orderId: string, rail: PaymentRail): Promise<{ domain: CheckoutDomain; resolved: ResolvedCheckoutRails }> {
  const result = await resolveOrderCheckoutRails(orderId);
  assertResolvedRailAllowed(result.domain, rail, result.resolved);
  return result;
}
