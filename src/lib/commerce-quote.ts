import type { MembershipTier } from "@/lib/membership-perks";
import { isSupportedHitpayCurrency } from "@/lib/store-currencies";
import type { ProductCustomizationSnapshot } from "@/lib/product-personalization";
import { resolveCapabilities } from "@/lib/product-capabilities";

export const COMMERCE_QUOTE_VERSION = "2026-09-06.1";
export const PERSONALIZED_COMMERCE_QUOTE_VERSION = "2026-09-27.2";

export type CommerceLineInput = {
  variant_id: string;
  product_id: string;
  /**
   * The line's INVENTORY kind. This stays `physical | power_up` because the
   * database snapshot validator derives `inventory_policy` from it; catalogue
   * kinds added in spec 015 (`digital_download`, `external_link`) are projected
   * onto this pair by the server and carry their real fulfilment in
   * `delivery_method`.
   */
  product_kind: "physical" | "power_up";
  quantity: number;
  unit_price_cents: number;
  currency: string;
  preorder: boolean;
  /**
   * Spec 015 T024 — the resolved delivery capability atom for this line
   * (`shipping | download | account_unlock | event_access | none`), attached by
   * the server from `resolveCapabilities`. Shipping is charged only for a line
   * whose delivery is `shipping`. Absent on legacy quotes, where the kind's
   * default delivery is used instead.
   */
  delivery_method?: string | null;
  gift_offer_id?: string;
  gift_offer_revision?: string;
  line_key?: string;
  customization?: ProductCustomizationSnapshot;
};

/**
 * Spec 015 T024 (FR-C05) — a line needs shipping only when its resolved
 * delivery method is `shipping`. A download, account unlock or event access
 * never ships. Legacy lines without a delivery method fall back to the kind's
 * default so a physical row still ships; the resolver is the single source of
 * truth, never a raw `product_kind === "physical"` test.
 */
export function commerceLineRequiresShipping(
  line: Pick<CommerceLineInput, "product_kind" | "delivery_method">,
): boolean {
  const overrides =
    line.delivery_method != null ? { delivery_method: line.delivery_method } : undefined;
  return resolveCapabilities(line.product_kind, overrides).needsShipping;
}

export type ProductDiscountRule = {
  id: string;
  product_ids: string[];
  min_quantity: number;
  percent: number;
};

export type FreeRewardQuoteBinding = { grant_id: string; policy_revision: string; effective_policy_revision: string; code: string; percent: 5|10 };
export type CommerceQuoteInput = {
  lines: CommerceLineInput[];
  membership: { tier: MembershipTier; welcome_eligible: boolean };
  free_reward?: FreeRewardQuoteBinding & { amount_cents: number };
  product_rules: ProductDiscountRule[];
  bundle_rules?: Array<{ id: string; product_ids: string[]; percent: number }>;
  promo?:
    | { id: string; kind: "percent"; value: number }
    | { id: string; kind: "amount"; value: number }
    | { id: string; kind: "free_shipping"; value: 0 };
  shipping: {
    region: string;
    rate_cents: number;
    free_above_cents: number | null;
    currency: string;
  } | null;
  tax_cents: number;
};

/**
 * The one member store-discount rate. The quote applies it and the order writer
 * snapshots it into `orders.member_discount_pct`; both read this so a reported
 * rate can never drift from the discount that was actually charged.
 * (The DB trigger `orders_recompute_totals` accepts only these exact pairs.)
 */
export function memberStoreDiscountPercent(tier: MembershipTier): number {
  return tier === "elite" ? 10 : tier === "pro" ? 5 : 0;
}

export type QuoteDiscount = {
  rule_id: string;
  source: "volume" | "bundle" | "member" | "welcome" | "promo" | "threshold";
  amount_cents: number;
};

export type CommerceQuote = {
  lines: Array<CommerceLineInput & {
    base_line_cents: number;
    product_discount_cents: number;
    eligible_line_cents: number;
    inventory_policy: "digital" | "preorder" | "stock";
  }>;
  base_subtotal_cents: number;
  product_discounts: QuoteDiscount[];
  eligible_order_subtotal_cents: number;
  order_discounts: QuoteDiscount[];
  shipping_qualifying_subtotal_cents: number;
  shipping_cents: number;
  shipping_discount_cents: number;
  shipping_discounts: QuoteDiscount[];
  shipping_region: string | null;
  tax_cents: number;
  grand_total_cents: number;
  merchandise_total_cents: number;
  payable_shipping_cents: number;
  currency: string;
  base_currency?: string;
  fx_rate_snapshot?: number | null;
  applied_rule_ids: string[];
  membership_snapshot: CommerceQuoteInput["membership"];
  quote_version: typeof COMMERCE_QUOTE_VERSION | typeof PERSONALIZED_COMMERCE_QUOTE_VERSION;
  promotion?: { code: string; discount_code_id: string | null };
  free_reward?: FreeRewardQuoteBinding;
};

export type HashedCommerceQuote = CommerceQuote & { quote_hash: string };

function cents(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > 2_147_483_647) {
    throw new Error(`QUOTE_INVALID_MONEY:${name}`);
  }
  return value;
}

function percentOf(value: number, percent: number): number {
  const basisPoints = Math.round(percent * 100);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100 ||
      Math.abs(percent * 100 - basisPoints) > 0.000001) {
    throw new Error("QUOTE_INVALID_PERCENT");
  }
  return Number((BigInt(value) * BigInt(basisPoints) + 5_000n) / 10_000n);
}

/** Integer allocation keeps a product-level rounding decision exact across variants. */
function allocate(amount: number, weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  if (!total) return weights.map(() => 0);
  const parts = weights.map((weight, index) => {
    const numerator = BigInt(amount) * BigInt(weight);
    return { index, value: Number(numerator / BigInt(total)), remainder: numerator % BigInt(total) };
  });
  let left = amount - parts.reduce((sum, part) => sum + part.value, 0);
  const ranked = [...parts].sort((a, b) => a.remainder === b.remainder
    ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (const part of ranked) {
    if (left-- <= 0) break;
    part.value++;
  }
  return parts.map((part) => part.value);
}

/** Called with trusted, server-resolved inputs; customer payloads are never quote inputs. */
export function calculateCommerceQuote(input: CommerceQuoteInput): CommerceQuote {
  if (!input.lines.length || input.lines.length > 100) throw new Error("QUOTE_INVALID_LINES");
  if (!["free", "plus", "pro", "elite"].includes(input.membership.tier) ||
      typeof input.membership.welcome_eligible !== "boolean") throw new Error("QUOTE_INVALID_MEMBERSHIP");
  const currency = input.lines[0].currency;
  if (!isSupportedHitpayCurrency(currency)) throw new Error("QUOTE_INVALID_CURRENCY");
  const seen = new Set<string>();
  const personalized = input.lines.some((line) => line.customization !== undefined);
  const lines = [...input.lines].sort((a, b) =>
    a.variant_id.localeCompare(b.variant_id) || (a.line_key ?? "").localeCompare(b.line_key ?? ""),
  ).map((line) => {
    const identity = `${line.variant_id}\u0000${line.line_key ?? ""}`;
    if (!line.variant_id || !line.product_id || seen.has(identity)) throw new Error("QUOTE_DUPLICATE_OR_MISSING_VARIANT");
    if ((line.customization === undefined) !== (line.line_key === undefined) ||
        (line.line_key !== undefined && !/^[a-f0-9]{64}$/.test(line.line_key)) ||
        (line.customization && (line.customization.schema_version !== 1 ||
          !/^[a-f0-9-]{36}$/.test(line.customization.config_revision) ||
          line.customization.restock_policy !== "blank_only_v1" || line.product_kind !== "physical" ||
          !!line.gift_offer_id))) {
      throw new Error("QUOTE_INVALID_CUSTOMIZATION");
    }
    seen.add(identity);
    if (line.currency !== currency) throw new Error("QUOTE_MIXED_CURRENCIES");
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 100) throw new Error("QUOTE_INVALID_QUANTITY");
    if (!["physical", "power_up"].includes(line.product_kind) || typeof line.preorder !== "boolean") throw new Error("QUOTE_INVALID_PRODUCT_KIND");
    const base = cents(cents(line.unit_price_cents, "unit") * line.quantity, "line");
    return { ...line, base_line_cents: base, product_discount_cents: 0, eligible_line_cents: base,
      inventory_policy: line.product_kind === "power_up" ? "digital" as const : line.preorder ? "preorder" as const : "stock" as const };
  });
  const baseSubtotal = cents(lines.reduce((sum, line) => sum + line.base_line_cents, 0), "subtotal");
  const productDiscounts: QuoteDiscount[] = [];
  const products = [...new Set(lines.filter((line) => !line.gift_offer_id).map((line) => line.product_id))].sort();
  const ruleIds = new Set<string>();
  for (const rule of input.product_rules) {
    if (!rule.id || ruleIds.has(rule.id) || !rule.product_ids.length ||
        rule.product_ids.some((id) => !id) || !Number.isSafeInteger(rule.min_quantity) || rule.min_quantity < 1) {
      throw new Error("QUOTE_UNSCOPED_OR_INVALID_PRODUCT_RULE");
    }
    percentOf(0, rule.percent);
    ruleIds.add(rule.id);
  }
  for (const productId of products) {
    const productLines = lines.filter((line) => line.product_id === productId && !line.gift_offer_id);
    const quantity = productLines.reduce((sum, line) => sum + line.quantity, 0);
    const subtotal = productLines.reduce((sum, line) => sum + line.base_line_cents, 0);
    const eligible = input.product_rules.filter((rule) => rule.product_ids.includes(productId) && quantity >= rule.min_quantity);
    const best = eligible.sort((a, b) => b.percent - a.percent || a.id.localeCompare(b.id))[0];
    if (!best) continue;
    const discount = percentOf(subtotal, best.percent);
    const allocated = allocate(discount, productLines.map((line) => line.base_line_cents));
    productLines.forEach((line, i) => {
      line.product_discount_cents = allocated[i];
      line.eligible_line_cents -= allocated[i];
    });
    if (discount) productDiscounts.push({ rule_id: best.id, source: "volume", amount_cents: discount });
  }
  // Bundle and volume campaigns are incompatible product benefits. Choose the
  // better complete campaign, never subtract both from the same merchandise.
  let bestBundle: { id: string; lines: typeof lines; amount: number } | null = null;
  for (const bundle of input.bundle_rules ?? []) {
    if (!bundle.id || ruleIds.has(bundle.id) || new Set(bundle.product_ids).size !== bundle.product_ids.length || bundle.product_ids.length < 2) throw new Error("QUOTE_INVALID_BUNDLE");
    ruleIds.add(bundle.id);
    percentOf(0, bundle.percent);
    if (!bundle.product_ids.every((id) => products.includes(id))) continue;
    const matching = lines.filter((line) => bundle.product_ids.includes(line.product_id) && !line.gift_offer_id);
    const amount = percentOf(matching.reduce((sum, line) => sum + line.base_line_cents, 0), bundle.percent);
    if (!bestBundle || amount > bestBundle.amount || (amount === bestBundle.amount && bundle.id < bestBundle.id)) bestBundle = { id: bundle.id, lines: matching, amount };
  }
  const volumeTotal = productDiscounts.reduce((sum, discount) => sum + discount.amount_cents, 0);
  if (bestBundle && bestBundle.amount > volumeTotal) {
    lines.forEach((line) => { line.product_discount_cents = 0; line.eligible_line_cents = line.base_line_cents; });
    const allocated = allocate(bestBundle.amount, bestBundle.lines.map((line) => line.base_line_cents));
    bestBundle.lines.forEach((line, index) => { line.product_discount_cents = allocated[index]; line.eligible_line_cents -= allocated[index]; });
    productDiscounts.splice(0, productDiscounts.length, { rule_id: bestBundle.id, source: "bundle", amount_cents: bestBundle.amount });
  }
  const eligibleSubtotal = baseSubtotal - productDiscounts.reduce((sum, discount) => sum + discount.amount_cents, 0);
  const tier = input.membership.tier;
  const memberPercent = memberStoreDiscountPercent(tier);
  // Stable ties favour an existing member perk, then welcome, then a promo.
  const benefits: QuoteDiscount[] = [
    { rule_id: `member:${tier}`, source: "member", amount_cents: percentOf(eligibleSubtotal, memberPercent) },
    { rule_id: "welcome:first-purchase", source: "welcome", amount_cents: input.membership.welcome_eligible && !input.free_reward ? percentOf(eligibleSubtotal, 10) : 0 },
  ];
  // The account reward is an alternative welcome benefit, never a stack.
  const reward = input.free_reward;
  if (reward) {
    const amount = cents(reward.amount_cents, "free_reward");
    if (amount > eligibleSubtotal && productDiscounts.length === 0) throw new Error("QUOTE_INVALID_FREE_REWARD");
    if (amount > 0 && productDiscounts.length === 0 && !input.promo &&
        tier !== "elite" && !personalized && lines.every(line => !line.gift_offer_id)) {
      benefits.push({rule_id: `welcome:free-claim:${reward.grant_id}`, source:"welcome", amount_cents:amount});
    }
  }
  if (input.promo) {
    if (!input.promo.id) throw new Error("QUOTE_INVALID_PROMO");
    const amount = input.promo.kind === "percent" ? percentOf(eligibleSubtotal, input.promo.value)
      : input.promo.kind === "amount" ? Math.min(eligibleSubtotal, cents(input.promo.value, "promo")) : 0;
    benefits.push({ rule_id: input.promo.id, source: "promo", amount_cents: amount });
  }
  const winner = benefits.reduce((best, current) => current.amount_cents > best.amount_cents ? current : best);
  const orderDiscounts = winner.amount_cents ? [winner] : [];
  // Spec 015 T024 — capability-driven, not `product_kind === "physical"`.
  const shippingLines = lines.filter((line) => commerceLineRequiresShipping(line));
  const shippingSubtotal = shippingLines.reduce((sum, line) => sum + line.base_line_cents, 0);
  let shipping = 0;
  let shippingDiscount: QuoteDiscount | null = null;
  if (shippingLines.length) {
    if (!input.shipping || input.shipping.currency !== currency || !input.shipping.region) throw new Error("QUOTE_SHIPPING_UNAVAILABLE");
    shipping = cents(input.shipping.rate_cents, "shipping");
    const threshold = input.shipping.free_above_cents;
    if (threshold !== null) cents(threshold, "shipping_threshold");
    if (threshold !== null && shippingSubtotal >= threshold) {
      shippingDiscount = { rule_id: `shipping:threshold:${input.shipping.region}`, source: "threshold", amount_cents: shipping };
    } else if (tier === "elite") {
      shippingDiscount = { rule_id: "shipping:elite", source: "member", amount_cents: shipping };
    } else if (input.promo?.kind === "free_shipping") {
      shippingDiscount = { rule_id: input.promo.id, source: "promo", amount_cents: shipping };
    }
  }
  const shippingDiscounts = shippingDiscount?.amount_cents ? [shippingDiscount] : [];
  const shippingDiscountCents = shippingDiscount?.amount_cents ?? 0;
  const tax = cents(input.tax_cents, "tax");
  return {
    lines, base_subtotal_cents: baseSubtotal, product_discounts: productDiscounts,
    eligible_order_subtotal_cents: eligibleSubtotal, order_discounts: orderDiscounts,
    shipping_qualifying_subtotal_cents: shippingSubtotal, shipping_cents: shipping,
    shipping_discount_cents: shippingDiscountCents, shipping_discounts: shippingDiscounts,
    shipping_region: shippingLines.length ? input.shipping!.region : null,
    tax_cents: tax,
    merchandise_total_cents: eligibleSubtotal - winner.amount_cents,
    payable_shipping_cents: shipping - shippingDiscountCents,
    grand_total_cents: cents(eligibleSubtotal - winner.amount_cents + shipping - shippingDiscountCents + tax, "total"),
    currency,
    applied_rule_ids: [...new Set([...productDiscounts, ...orderDiscounts, ...shippingDiscounts].map((discount) => discount.rule_id))].sort(),
    ...(reward && winner.rule_id === `welcome:free-claim:${reward.grant_id}` && winner.amount_cents > 0
      ? {free_reward:{grant_id:reward.grant_id,policy_revision:reward.policy_revision,effective_policy_revision:reward.effective_policy_revision,code:reward.code,percent:reward.percent}} : {}),
    membership_snapshot: { ...input.membership },
    quote_version: personalized ? PERSONALIZED_COMMERCE_QUOTE_VERSION : COMMERCE_QUOTE_VERSION,
  };
}

export async function hashCommerceQuote(quote: CommerceQuote): Promise<HashedCommerceQuote> {
  const bytes = new TextEncoder().encode(canonicalQuoteJson(quote));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const quote_hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { ...quote, quote_hash };
}

/** JSONB can reorder object keys; hashing must survive a database round trip. */
function canonicalQuoteJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalQuoteJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalQuoteJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * Spec 015 FR-E05 — the mapped quote refusals that must reach the shopper as
 * specific, actionable copy instead of the generic "We couldn't confirm this
 * price". Only the server-fn `message` survives the boundary, so the codes are
 * carried as the error message. `parseQuoteLineIssues` handles the per-line
 * codes; this handles the cart-level ones.
 */
export const QUOTE_REFUSAL_CODES = [
  "QUOTE_MIXED_CURRENCY",
  "QUOTE_ZERO_TOTAL_USE_FREE_CLAIM",
  "QUOTE_SHIPPING_UNAVAILABLE",
  "QUOTE_SIGN_IN_REQUIRED",
] as const;
export type QuoteRefusalCode = (typeof QUOTE_REFUSAL_CODES)[number];

export function parseQuoteRefusal(error: unknown): QuoteRefusalCode | null {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return (QUOTE_REFUSAL_CODES as readonly string[]).find((code) => message.includes(code)) as
    | QuoteRefusalCode
    | undefined ?? null;
}
