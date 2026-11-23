/**
 * Spec 037 A09 — gift eligibility policy. This is NOT a pricing engine.
 * The canonical quote alone prices the gift; the order finalizer reserves
 * physical stock and the database claim guard enforces global/user caps.
 */
import { z } from "zod";

const isoInstant = z.string().datetime({ offset: true }).nullable().optional();
export const giftCampaignFieldsSchema = z
  .object({
    trigger_product_ids: z.array(z.string().uuid()).max(50).default([]),
    trigger_collection_ids: z.array(z.string().uuid()).max(50).default([]),
    min_quantity: z.number().int().min(1).max(100).default(1),
    gift_quantity: z.number().int().min(1).max(5).default(1),
    selection_mode: z.enum(["automatic", "customer"]).default("automatic"),
    starts_at: isoInstant,
    ends_at: isoInstant,
    membership_tiers: z
      .array(z.enum(["free", "plus", "pro", "elite"]))
      .max(4)
      .default([]),
    per_customer_limit: z.number().int().min(1).max(100).nullable().optional(),
    campaign_limit: z.number().int().min(1).max(1000000).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.starts_at &&
      value.ends_at &&
      Date.parse(value.ends_at) <= Date.parse(value.starts_at)
    ) {
      ctx.addIssue({ code: "custom", path: ["ends_at"], message: "End must be after start" });
    }
    for (const field of [
      "trigger_product_ids",
      "trigger_collection_ids",
      "membership_tiers",
    ] as const) {
      if (new Set(value[field]).size !== value[field].length) {
        ctx.addIssue({ code: "custom", path: [field], message: "Duplicates are not allowed" });
      }
    }
  });

export type GiftCampaignFields = z.infer<typeof giftCampaignFieldsSchema>;
export type GiftQualifyingLine = {
  product_id: string;
  collection_id?: string | null;
  quantity: number;
  unit_price_cents: number;
};
export type GiftPolicyReason =
  | "eligible"
  | "inactive"
  | "not_product"
  | "wrong_currency"
  | "not_started"
  | "ended"
  | "membership"
  | "trigger"
  | "quantity"
  | "spend"
  | "invalid_configuration";
export type GiftEligibility = {
  eligible: boolean;
  reason: GiftPolicyReason;
  qualifying_quantity: number;
  qualifying_subtotal_cents: number;
};
export type GiftOfferPolicy = Partial<GiftCampaignFields> & {
  active: boolean;
  reward_type: string;
  currency: string;
  threshold_cents: number;
};

/** All prices/lines MUST originate from the server's resolved catalogue. */
export function evaluateGiftPolicy(
  offer: GiftOfferPolicy,
  cart: { currency: string; tier: string; now: Date; lines: GiftQualifyingLine[] },
): GiftEligibility {
  const result = (reason: GiftPolicyReason, quantity = 0, subtotal = 0): GiftEligibility => ({
    eligible: reason === "eligible",
    reason,
    qualifying_quantity: quantity,
    qualifying_subtotal_cents: subtotal,
  });
  if (!offer.active) return result("inactive");
  if (offer.reward_type !== "product") return result("not_product");
  if (offer.currency !== cart.currency) return result("wrong_currency");
  const parsed = giftCampaignFieldsSchema.safeParse(offer);
  if (
    !parsed.success ||
    !Number.isSafeInteger(offer.threshold_cents) ||
    offer.threshold_cents < 0
  ) {
    return result("invalid_configuration");
  }
  const rules = parsed.data;
  const now = cart.now.getTime();
  if (!Number.isFinite(now)) return result("invalid_configuration");
  if (rules.starts_at && now < Date.parse(rules.starts_at)) return result("not_started");
  if (rules.ends_at && now >= Date.parse(rules.ends_at)) return result("ended");
  if (
    rules.membership_tiers.length &&
    !rules.membership_tiers.some((requiredTier) => requiredTier === cart.tier)
  )
    return result("membership");
  const qualifying = cart.lines.filter(
    (line) =>
      (rules.trigger_product_ids.length === 0 && rules.trigger_collection_ids.length === 0) ||
      rules.trigger_product_ids.includes(line.product_id) ||
      (line.collection_id != null && rules.trigger_collection_ids.includes(line.collection_id)),
  );
  if (!qualifying.length) return result("trigger");
  let quantity = 0;
  let subtotal = 0;
  for (const line of qualifying) {
    if (
      !Number.isSafeInteger(line.quantity) ||
      line.quantity <= 0 ||
      !Number.isSafeInteger(line.unit_price_cents) ||
      line.unit_price_cents < 0
    ) {
      return result("invalid_configuration");
    }
    quantity += line.quantity;
    subtotal += line.quantity * line.unit_price_cents;
    if (!Number.isSafeInteger(subtotal)) return result("invalid_configuration");
  }
  if (quantity < rules.min_quantity) return result("quantity", quantity, subtotal);
  if (subtotal < offer.threshold_cents) return result("spend", quantity, subtotal);
  return result("eligible", quantity, subtotal);
}

/**
 * Physical gifts are stock-gated even when their ordinary paid SKU supports
 * preorder/unlimited fulfilment. The quote forces preorder:false and the
 * PostgreSQL finalizer must reserve real physical units atomically.
 */
export function canBypassGiftStock(
  productKind: string | null | undefined,
  caps: { catalogBypass: boolean; needsShipping: boolean; needsStockGate: boolean },
): boolean {
  return productKind != null && productKind !== "physical" &&
    ["digital_download", "power_up", "external_link"].includes(productKind) &&
    (caps.catalogBypass || (!caps.needsShipping && !caps.needsStockGate));
}

/** A customer-selected gift never silently falls back to another SKU. */
export function selectGiftVariant<T extends { id: string; stock: number; reserved: number }>(
  variants: readonly T[],
  options: {
    allowed_ids: readonly string[];
    selected_id?: string | null;
    selection_mode: "automatic" | "customer";
    gift_quantity: number;
    bypass_stock?: (variant: T) => boolean;
  },
): T | null {
  const eligible = variants.filter(
    (variant) =>
      (options.allowed_ids.length === 0 || options.allowed_ids.includes(variant.id)) &&
      (options.bypass_stock?.(variant) ||
        (Number.isSafeInteger(variant.stock) &&
          Number.isSafeInteger(variant.reserved) &&
          variant.stock - variant.reserved >= options.gift_quantity)),
  );
  if (options.selected_id) return eligible.find((v) => v.id === options.selected_id) ?? null;
  if (options.selection_mode === "customer") return null;
  // A merchant-defined rotation pool defines priority. With no pool, the
  // caller's verified price ascending query picks the cheapest eligible SKU.
  if (options.allowed_ids.length > 0) {
    for (const id of options.allowed_ids) {
      const variant = eligible.find((candidate) => candidate.id === id);
      if (variant) return variant;
    }
    return null;
  }
  return eligible[0] ?? null;
}
