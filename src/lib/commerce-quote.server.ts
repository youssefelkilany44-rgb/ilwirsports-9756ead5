import {readFreeRewardQuote} from "@/lib/store/free-reward-quote.server";
import {readWelcomeEligibility} from "@/lib/store/welcome-eligibility.server";
import { resolveStoreTaxPolicy } from "@/lib/store/tax-policy";
import { calculateCommerceQuote, commerceLineRequiresShipping, hashCommerceQuote, PERSONALIZED_COMMERCE_QUOTE_VERSION, type CommerceLineInput, type CommerceQuoteInput, type HashedCommerceQuote } from "@/lib/commerce-quote";
import { resolveActiveMembershipTier } from "@/lib/membership.functions";
import { resolveShippingRegion } from "@/lib/store-shipping";
import { resolveProductCapabilities, type ProductCapabilities, type ProductCapabilityInput } from "@/lib/product-capabilities";
import { buildProductCustomization, parsePublishedProductInput } from "@/lib/product-personalization";
import type { CommerceLineRequest } from "@/lib/commerce-line-request";
import { productTierAccess } from "@/lib/store/product-tier-restriction";
import { canBypassGiftStock, evaluateGiftPolicy, selectGiftVariant } from "@/lib/store-gift-policy";
import {
  INT4_SAFE_MONEY_MAX_CENTS,
  PHYSICAL_REGION_CURRENCY,
  convertMyrCentsToCurrency,
  isSupportedHitpayCurrency,
} from "@/lib/store-currencies";
import { resolveMyrFxRate } from "@/lib/fx-rates.server";

/**
 * Spec 015 T024 — project the catalogue kind onto the two inventory kinds the
 * commerce snapshot understands. `digital_download` / `external_link` (and any
 * future non-physical kind) are stored as `power_up`, i.e. inventory
 * `digital` (no stock gate). The real fulfilment travels on the line as
 * `delivery_method`, which is what decides shipping. Entitlements are granted
 * from the product row, never from this projection, so nothing downstream
 * mistakes a download for an account unlock.
 */
function quoteLineKind(
  rawKind: string | null | undefined,
  caps: ProductCapabilities,
): "physical" | "power_up" {
  if (rawKind === "physical") return "physical";
  if (caps.fulfillmentType === "physical" || caps.fulfillmentType === "bundle") return "physical";
  return "power_up";
}

function lineDeliveryMethod(caps: ProductCapabilities): string | null {
  return typeof caps.deliveryMethod === "string" ? caps.deliveryMethod : null;
}

/** Mirrors the pure module's `percentOf` guard so a bad rule is skipped, not thrown. */
function isValidPercent(percent: unknown): percent is number {
  if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > 100) return false;
  return Math.abs(percent * 100 - Math.round(percent * 100)) <= 0.000001;
}

type GiftCandidate = {
  id: string;
  stock: number;
  reserved: number;
  products: ProductCapabilityInput & {
    id: string;
    currency: string;
    is_active: boolean;
    status: string;
    customer_input_schema?: unknown | null;
    metadata?: unknown;
  };
};

type SkippedOffer = { scope: string; id: string; reason: string };

/**
 * FR-E05 — a single misconfigured offer must never block every checkout. The
 * offer is skipped for this quote (the customer is still priced correctly) and
 * the owner is alerted once, best-effort, so it gets fixed. Alerting can never
 * throw and never changes the quote.
 */
async function alertSkippedOffers(skipped: SkippedOffer[]): Promise<void> {
  try {
    const { notifyAdmins } = await import("@/lib/notify-admins.server");
    await Promise.all(skipped.map((offer) => notifyAdmins({
      title: "A store offer was skipped",
      body: `The ${offer.scope} ${offer.id} could not be applied and was skipped (${offer.reason}). Customers were still quoted the correct price. Fix it in Admin → Store → Offers.`,
      url: "/admin/store",
      dedupeKey: `store_offer_skipped:${offer.scope}:${offer.id}`,
      event: "store_offer_skipped",
      source: "commerce-quote",
    })));
  } catch (error) {
    console.warn("[commerce-quote] skipped-offer alert failed", (error as Error)?.message ?? String(error));
  }
}

type QueryError = { message: string } | null;
type QuoteClient = {
  from: (table: string) => any;
  rpc: (...args: any[]) => PromiseLike<{ data: unknown; error: unknown }>;
};

type MembershipUnavailableError = Error & {
  code: "QUOTE_MEMBERSHIP_UNAVAILABLE";
  reason: string;
};

function membershipUnavailable(reason: string): MembershipUnavailableError {
  const error = new Error("QUOTE_MEMBERSHIP_UNAVAILABLE") as MembershipUnavailableError;
  error.code = "QUOTE_MEMBERSHIP_UNAVAILABLE";
  error.reason = reason;
  return error;
}

export type QuoteRequest = {
  items: CommerceLineRequest[];
  shipping_country?: string;
  checkout_currency?: string | null;
  reward_code?: string | null;
  selected_gift_variant_id?: string | null;
};

/**
 * Line-specific configuration refusals. The message is a stable machine code
 * (`QUOTE_LINE_NEEDS_CONFIGURATION:<variant_id>`, segments joined by `;` when
 * several lines are affected) because only `message` survives the server-fn
 * boundary. The bag reads it to point the shopper at the exact line to fix;
 * the quote itself still refuses — an unconfigured personalised line is never
 * priced. Every affected line is collected before refusing so the shopper
 * sees all of them at once. Parsed client-side by parseQuoteLineIssues.
 */
function requireRead(error: QueryError, name: string) {
  if (error) throw new Error(`QUOTE_READ_FAILED:${name}`);
}

/** Both callers supply a server client; userId must come from verified auth, not input. */
export async function resolveCommerceQuote(
  client: QuoteClient,
  request: QuoteRequest,
  userId: string | null,
  previewCatalogue?: { variants: any[] },
  options: { suppressOfferAlerts?: boolean } = {},
): Promise<HashedCommerceQuote> {
  if (!request.items.length || request.items.length > 100) throw new Error("QUOTE_INVALID_LINES");
  const quantityByVariant = new Map<string, number>();
  for (const item of request.items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) throw new Error("QUOTE_INVALID_QUANTITY");
    quantityByVariant.set(item.variant_id, (quantityByVariant.get(item.variant_id) ?? 0) + item.quantity);
  }
  // Only the staff preview server supplies this catalogue. Public request schemas
  // never accept it, and preview orders never call the live finalizer.
  const { data: variants, error: variantError } = previewCatalogue
    ? { data: previewCatalogue.variants, error: null }
    : await client.from("product_variants")
    .select("id, price_cents, stock, reserved, package_id, products:product_id(id, slug, store_slug, price_cents, currency, product_kind, preorder, fulfillment_type, inventory_policy, delivery_method, billing_model, payment_policy, is_active, status, catalog_visible, archived_at, draft_of, early_access_until, customer_input_schema, requires_package, metadata, collection_id)")
    .in("id", [...quantityByVariant.keys()]);
  requireRead(variantError, "variants");
  if (!variants || variants.length !== quantityByVariant.size) throw new Error("QUOTE_ITEMS_UNAVAILABLE");
  const distinctStoreSlugs = new Set(
    (variants as any[]).map((v) => (v?.products?.store_slug as string | undefined) ?? "ilwir"),
  );
  if (distinctStoreSlugs.size > 1) throw new Error("CROSS_STORE_CART_NOT_ALLOWED");
  const cartStoreSlug = [...distinctStoreSlugs][0] ?? "ilwir";
  let tier: CommerceQuoteInput["membership"]["tier"] = "free";
  let welcomeEligible = false;
  if (userId) {
    const membership = await resolveActiveMembershipTier(client, userId);
    if (!membership.ok) throw membershipUnavailable(membership.reason);
    tier = membership.tier;
    welcomeEligible = await readWelcomeEligibility(client,userId);
  }
  const byVariant = new Map((variants as any[]).map((variant) => [variant.id, variant]));
  const linesByIdentity = new Map<string, CommerceLineInput>();
  const lineIssues: string[] = [];
  for (const item of request.items) {
    const variant: any = byVariant.get(item.variant_id);
    if (!variant) throw new Error("QUOTE_ITEMS_UNAVAILABLE");
    const product = variant.products;
    const quantity = quantityByVariant.get(variant.id)!;
    // §6 seam: capability checks replace the inline product_kind switch.
    // Semantics preserved exactly (power_up bypasses visibility; physical
    // non-preorder is stock-gated).
    const caps = resolveProductCapabilities(product);
    if (!product || product.archived_at || product.status === "archived" ||
        !caps.supported || caps.refused ||
        product.product_kind === "external_link" || caps.fulfillmentType === "none" ||
        (!previewCatalogue && (!product.is_active || product.status !== "published" || product.draft_of ||
        (!product.catalog_visible && !caps.catalogBypass)))) throw new Error("QUOTE_ITEMS_UNAVAILABLE");
    // Preview catalogues are staff-only and cannot reach the live finalizer.
    // Every live line uses the DB metadata and the server-resolved tier.
    if (!previewCatalogue) {
      const access = productTierAccess(product.metadata, tier);
      if (access === "invalid") throw new Error("QUOTE_PRODUCT_RESTRICTION_UNAVAILABLE");
      if (access === "ineligible") throw new Error("QUOTE_MEMBERSHIP_REQUIRED");
    }
    // FR-A06: the package requirement is product configuration, not a slug check.
    // A row whose product config requires a package must be quoted with one.
    if (product.requires_package === true && !variant.package_id) throw new Error("QUOTE_PACKAGE_UNAVAILABLE");
    // T084 — XP boosts are account-bound (XP grants to a user_id) and guest
    // checkout cannot resolve them, so a signed-out quote or order containing
    // a power_up line refuses instead of pricing it. Staff preview passes an
    // explicit catalogue and never reaches the live finalizer, so it is exempt.
    if (!previewCatalogue && !userId && product.product_kind === "power_up") throw new Error("QUOTE_SIGN_IN_REQUIRED");
    if (!previewCatalogue && tier === "free" && product.early_access_until && Date.parse(product.early_access_until) > Date.now()) throw new Error("QUOTE_MEMBERSHIP_REQUIRED");
    if (caps.needsStockGate) {
      if (!Number.isSafeInteger(variant.stock) || !Number.isSafeInteger(variant.reserved) ||
          variant.stock - variant.reserved < quantity) throw new Error("QUOTE_INSUFFICIENT_STOCK");
    }
    let publishedConfig = null;
    if (product.customer_input_schema != null) {
      try { publishedConfig = parsePublishedProductInput(product.customer_input_schema); }
      catch { throw new Error("QUOTE_INPUT_CONFIGURATION_INVALID"); }
    }
    // FR-A06: gate on the published input config being disabled, not on the slug.
    if (publishedConfig && !publishedConfig.enabled) {
      throw new Error("Kit printing is temporarily unavailable. Please check back later.");
    }
    if (publishedConfig?.enabled && !item.customization) {
      lineIssues.push(`QUOTE_LINE_NEEDS_CONFIGURATION:${variant.id}`);
      continue;
    }
    if (item.customization && item.customization.config_revision !== publishedConfig?.revision) {
      lineIssues.push(`QUOTE_LINE_CONFIG_STALE:${variant.id}`);
      continue;
    }
    const configured = await buildProductCustomization(
      publishedConfig, item.customization?.values ?? null, variant.id,
    );
    const identity = `${variant.id}\u0000${configured?.line_key ?? ""}`;
    const existing = linesByIdentity.get(identity);
    if (existing) {
      existing.quantity += item.quantity;
      if (existing.quantity > 100) throw new Error("QUOTE_INVALID_QUANTITY");
      continue;
    }
    linesByIdentity.set(identity, {
      variant_id: variant.id, product_id: product.id,
      product_kind: quoteLineKind(product.product_kind, caps),
      delivery_method: lineDeliveryMethod(caps),
      preorder: product.preorder === true, quantity: item.quantity, currency: product.currency,
      unit_price_cents: variant.price_cents ?? product.price_cents,
      ...(configured ?? {}),
    });
  }
  if (lineIssues.length) throw new Error([...new Set(lineIssues)].join(";"));
  const lines: CommerceLineInput[] = [...linesByIdentity.values()];
  // These catalogue offer reads are independent once the paid lines are
  // verified. One parallel round trip, not three serial network waits.
  const [tierRead,bundleRead,giftRead] = await Promise.all([
    client.from("store_volume_tiers").select("id, product_id, min_qty, discount_pct, active").eq("active", true),
    client.from("product_bundles").select("id, product_ids, discount_pct").eq("active", true),
    client.from("store_gwp_offers")
      .select("id, reward_type, threshold_cents, currency, gift_product_id, gift_variant_id, gift_variant_rotation, trigger_product_ids, trigger_collection_ids, min_quantity, gift_quantity, selection_mode, starts_at, ends_at, membership_tiers, per_customer_limit, campaign_limit, updated_at")
      .eq("active", true).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const {data:tiers,error:tierError}=tierRead;
  requireRead(tierError, "product_rules");
  if (!tiers) throw new Error("QUOTE_RULES_UNAVAILABLE");
  // FR-E05 — a misconfigured or unscoped offer is skipped for THIS quote (the
  // customer is still priced correctly) instead of failing every checkout. The
  // owner is alerted once so the row gets fixed.
  const skippedOffers: SkippedOffer[] = [];
  const usableTiers = (tiers as any[]).filter((rule: any) => {
    const valid = !!rule.id && !!rule.product_id && Number.isSafeInteger(rule.min_qty) &&
      rule.min_qty >= 1 && isValidPercent(rule.discount_pct);
    if (!valid) skippedOffers.push({
      scope: "volume tier",
      id: String(rule?.id ?? "unknown"),
      reason: !rule?.product_id ? "unscoped product" : "invalid threshold or percent",
    });
    return valid;
  });
  const { data: bundles, error: bundleError } = bundleRead;
  requireRead(bundleError, "bundles");
  if (!bundles) throw new Error("QUOTE_RULES_UNAVAILABLE");
  const usableBundles = (bundles as any[]).filter((bundle: any) => {
    const ids: string[] = Array.isArray(bundle.product_ids) ? bundle.product_ids : [];
    // A bundle whose products are simply absent from this cart is not
    // misconfigured — it just does not apply. Only a malformed row is skipped.
    const valid = !!bundle.id && ids.length >= 2 && new Set(ids).size === ids.length &&
      ids.every((id) => typeof id === "string" && id.length > 0) && isValidPercent(bundle.discount_pct);
    if (!valid) skippedOffers.push({
      scope: "bundle",
      id: String(bundle?.id ?? "unknown"),
      reason: "malformed product set or percent",
    });
    return valid;
  });
  const {data:giftOffer,error:giftError}=giftRead;
  requireRead(giftError, "gift_offer");
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unit_price_cents, 0);
  const giftEligibility = giftOffer ? evaluateGiftPolicy(
    { ...giftOffer, active: true },
    { currency: lines[0].currency, tier, now: new Date(),
      lines: request.items.map((item) => {
        const variant = byVariant.get(item.variant_id);
        const product = variant.products;
        return { product_id: product.id, collection_id: product.collection_id,
          quantity: item.quantity, unit_price_cents: variant.price_cents ?? product.price_cents };
      }),
    },
  ) : null;
  // Per-customer campaign caps require a stable authenticated user key.
  // Never create a guest gift that the SQL claim guard must later reject.
  if (giftOffer && giftEligibility?.eligible && (!giftOffer.per_customer_limit || userId)) {
    if (!giftOffer.gift_product_id) {
      skippedOffers.push({ scope: "gift offer", id: String(giftOffer.id), reason: "missing gift product" });
    } else {
      const { data: gifts, error } = await client.from("product_variants")
        .select("id, stock, reserved, products:product_id(id, currency, product_kind, preorder, fulfillment_type, inventory_policy, delivery_method, billing_model, payment_policy, is_active, status, customer_input_schema, metadata)")
        .eq("product_id", giftOffer.gift_product_id).order("price_cents", { ascending: true });
      requireRead(error, "gift_variants");
      const rotation: string[] = Array.isArray(giftOffer.gift_variant_rotation) ? giftOffer.gift_variant_rotation : [];
      const permitted = rotation.length ? rotation : giftOffer.gift_variant_id ? [giftOffer.gift_variant_id] : null;
      const candidates = (gifts ?? []).filter((v: any) => !quantityByVariant.has(v.id) &&
        v.products?.is_active && v.products.status === "published" && v.products.currency === lines[0].currency &&
        v.products.customer_input_schema == null &&
        (previewCatalogue || productTierAccess(v.products.metadata, tier) === "eligible"));
      const gift = selectGiftVariant<GiftCandidate>(candidates as GiftCandidate[], {
        allowed_ids: permitted ?? [],
        selected_id: request.selected_gift_variant_id,
        selection_mode: giftOffer.selection_mode === "customer" ? "customer" : "automatic",
        gift_quantity: giftOffer.gift_quantity ?? 1,
        bypass_stock: (variant) => {
          const caps = resolveProductCapabilities(variant.products);
          return canBypassGiftStock(variant.products.product_kind, caps);
        },
      });
      if (!gift) {
        // No usable gift variant: skip the gift entirely. The discount is not
        // applied, so the total is never lower than the correct price.
        // A tier-specific gift is not a broken offer for an ineligible buyer.
        if (!candidates?.length || candidates.some((v: any) => productTierAccess(v.products.metadata, tier) === "invalid")) {
          skippedOffers.push({ scope: "gift offer", id: String(giftOffer.id), reason: "no usable gift variant" });
        }
      } else {
        const giftCaps = resolveProductCapabilities(gift.products);
        lines.push({ variant_id: gift.id, product_id: gift.products.id,
          product_kind: quoteLineKind(gift.products.product_kind, giftCaps),
          delivery_method: lineDeliveryMethod(giftCaps),
          // A physical free gift must reserve stock even when the source SKU is
          // configured for ordinary paid preorders. Never grant an unreserved gift.
          currency: gift.products.currency, preorder: false, quantity: giftOffer.gift_quantity ?? 1, unit_price_cents: 0,
          gift_offer_id: giftOffer.id, gift_offer_revision: giftOffer.updated_at });
      }
    }
  }
  if (skippedOffers.length && !options?.suppressOfferAlerts) await alertSkippedOffers(skippedOffers);
  const region = resolveShippingRegion(request.shipping_country ?? "MY");
  let shipping: CommerceQuoteInput["shipping"] = null;
  if (lines.some((line) => commerceLineRequiresShipping(line))) {
    const shippingTable = cartStoreSlug === "littleegyptshop" ? "les_shipping_rates" : "shipping_rates";
    const { data: rate, error } = await (client as any).from(shippingTable)
      .select("region, rate_cents, free_above_cents, currency").eq("region", region).maybeSingle();
    requireRead(error, "shipping");
    shipping = rate;
  }
  // The account-scoped RPC is authoritative for eligibility, revision and cents.
  const grant = userId ? await readFreeRewardQuote(client,userId,lines) : null;
  if (grant && grant.status !== "none") welcomeEligible = false;
  const accountCode = request.reward_code?.trim().toUpperCase().startsWith("ILWIR-") ?? false;
  if (accountCode && (!grant || grant.status !== "available" || grant.amount_cents === 0 ||
      grant.code !== request.reward_code?.trim().toUpperCase())) {
    throw new Error("QUOTE_FREE_REWARD_INELIGIBLE");
  }
  const freeReward = grant?.status === "available" && grant.effective_policy_revision && grant.amount_cents > 0
    ? {grant_id:grant.grant_id,policy_revision:grant.policy_revision,effective_policy_revision:grant.effective_policy_revision,code:grant.code,percent:grant.percent,amount_cents:grant.amount_cents} : undefined;
  let promo: CommerceQuoteInput["promo"];
  let promotion: HashedCommerceQuote["promotion"];
  if (request.reward_code && !accountCode) {
    const { resolveRewardCode, resolveDiscountCode } = await import("@/lib/orders.functions");
    const result = userId
      ? await resolveRewardCode(client, userId, request.reward_code, subtotal, lines[0].currency)
      : await resolveDiscountCode(request.reward_code, subtotal, lines[0].currency);
    if (!result.ok) throw new Error(result.message);
    promotion = { code: result.reward.code, discount_code_id: result.discountCodeId ?? null };
    promo = result.reward.freeShipping ? { id: result.reward.code, kind: "free_shipping", value: 0 }
      : result.reward.amountCents ? { id: result.reward.code, kind: "amount", value: result.reward.amountCents }
      : { id: result.reward.code, kind: "percent", value: result.reward.percent ?? 0 };
  }
  let calculated: ReturnType<typeof calculateCommerceQuote>;
  try {
    calculated = calculateCommerceQuote({
      lines, membership: { tier, welcome_eligible: welcomeEligible }, shipping, free_reward:freeReward,
      product_rules: usableTiers.map((rule: any) => ({ id: rule.id, product_ids: [rule.product_id], min_quantity: rule.min_qty, percent: rule.discount_pct })),
      bundle_rules: usableBundles.map((bundle: any) => ({ id: bundle.id, product_ids: bundle.product_ids, percent: bundle.discount_pct })),
      // The current Store does not collect a separate tax line; never infer a tax
      // rate from the viewer's locale. A tax-policy change requires a quote version.
      promo, tax_cents: resolveStoreTaxPolicy().tax_cents,
    });
  } catch (error) {
    // FR-E05 — the cart-level refusals the shopper must see as specific copy,
    // never the generic "We couldn't confirm this price".
    const message = error instanceof Error ? error.message : "";
    if (message.includes("QUOTE_MIXED_CURRENCIES")) throw new Error("QUOTE_MIXED_CURRENCY");
    throw error;
  }
  if (accountCode && !calculated.free_reward) throw new Error("QUOTE_FREE_REWARD_INELIGIBLE");
  if (promotion && calculated.applied_rule_ids.includes(promotion.code)) calculated.promotion = promotion;
  // A MYR 0 cart completes through the free-claim rail, never the payment rail
  // (FR-D01). Surface the mapped code so the UI sends the shopper there.
  if (calculated.grand_total_cents === 0) throw new Error("QUOTE_ZERO_TOTAL_USE_FREE_CLAIM");

  // R170: Multi-currency settlement conversion from MYR base.
  // Physical orders follow shipping region (MY->MYR, SG->SGD, BN->BND, TH->THB, ID->IDR, INTL->USD)
  // unless an explicit supported checkout_currency is requested (e.g. Paid Digital 134 currencies).
  const requestedCur = (request.checkout_currency ?? "").trim().toUpperCase();
  const targetCurrency =
    requestedCur && isSupportedHitpayCurrency(requestedCur)
      ? requestedCur
      : calculated.shipping_region
        ? PHYSICAL_REGION_CURRENCY[region]
        : calculated.currency;

  if (calculated.currency === "MYR" && targetCurrency !== "MYR") {
    const fx = await resolveMyrFxRate(targetCurrency);
    const conv = (myrCents: number) => convertMyrCentsToCurrency(myrCents, targetCurrency, fx.rate);
    const convLines = calculated.lines.map((line) => {
      const unit = conv(line.unit_price_cents);
      const baseLine = unit * line.quantity;
      const prodDisc = conv(line.product_discount_cents);
      return {
        ...line,
        currency: targetCurrency,
        unit_price_cents: unit,
        base_line_cents: baseLine,
        product_discount_cents: prodDisc,
        eligible_line_cents: Math.max(0, baseLine - prodDisc),
      };
    });
    const baseSubtotal = convLines.reduce((sum, l) => sum + l.base_line_cents, 0);
    const prodDiscounts = calculated.product_discounts.map((d) => ({ ...d, amount_cents: conv(d.amount_cents) }));
    const eligibleSubtotal = Math.max(0, baseSubtotal - prodDiscounts.reduce((s, d) => s + d.amount_cents, 0));
    const orderDiscounts = calculated.order_discounts.map((d) => ({
      ...d,
      amount_cents: Math.min(eligibleSubtotal, conv(d.amount_cents)),
    }));
    const orderDiscountTotal = orderDiscounts.reduce((s, d) => s + d.amount_cents, 0);
    const merchandiseTotal = Math.max(0, eligibleSubtotal - orderDiscountTotal);
    const shippingCents = conv(calculated.shipping_cents);
    const shippingDiscountCents = Math.min(shippingCents, conv(calculated.shipping_discount_cents));
    const shippingDiscounts = calculated.shipping_discounts.map((d) => ({
      ...d,
      amount_cents: Math.min(shippingCents, conv(d.amount_cents)),
    }));
    const payableShipping = Math.max(0, shippingCents - shippingDiscountCents);
    const taxCents = conv(calculated.tax_cents);
    const grandTotal = merchandiseTotal + payableShipping + taxCents;
    if (grandTotal > INT4_SAFE_MONEY_MAX_CENTS) {
      throw new Error(`QUOTE_CURRENCY_LIMIT_EXCEEDED:${targetCurrency}`);
    }
    calculated = {
      ...calculated,
      lines: convLines,
      base_subtotal_cents: baseSubtotal,
      product_discounts: prodDiscounts,
      eligible_order_subtotal_cents: eligibleSubtotal,
      order_discounts: orderDiscounts,
      shipping_qualifying_subtotal_cents: conv(calculated.shipping_qualifying_subtotal_cents),
      shipping_cents: shippingCents,
      shipping_discount_cents: shippingDiscountCents,
      shipping_discounts: shippingDiscounts,
      tax_cents: taxCents,
      merchandise_total_cents: merchandiseTotal,
      payable_shipping_cents: payableShipping,
      grand_total_cents: grandTotal,
      currency: targetCurrency,
      base_currency: "MYR",
      fx_rate_snapshot: fx.rate,
    };
  }

  return hashCommerceQuote(calculated);
}

export async function persistCommerceQuote(
  client: QuoteClient,
  orderId: string,
  quote: HashedCommerceQuote,
): Promise<void> {
  const finalize = quote.quote_version === PERSONALIZED_COMMERCE_QUOTE_VERSION
    ? "finalize_personalized_commerce_quote" : "finalize_commerce_quote";
  const { data, error } = await client.rpc(finalize, { _order_id: orderId, _quote: quote });
  if (error && typeof error === "object" && "message" in error &&
      typeof error.message === "string" && /INSUFFICIENT_STOCK/.test(error.message)) {
    throw new Error("An item just sold out. Review your cart and try again.");
  }
  if (error || !data || (data as HashedCommerceQuote).quote_hash !== quote.quote_hash) {
    throw new Error("QUOTE_PERSISTENCE_FAILED");
  }
}
