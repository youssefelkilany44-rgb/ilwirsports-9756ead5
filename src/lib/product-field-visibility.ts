/**
 * Spec 014 T-014-052 — which product-creation fields a kind may show.
 *
 * WHY THIS MODULE EXISTS
 * The task's architecture constraint is explicit: "Field visibility is driven by
 * `resolveProductCapabilities`, **not** a hand-written switch per screen."
 *
 * The product dialog used to decide visibility inline with
 * `v.product_kind === "power_up" && (...)`. That is exactly the per-screen switch
 * the constraint forbids, and it is how a second kind quietly gets the wrong
 * fields: every new screen re-implements the rule slightly differently.
 *
 * Here there is ONE list of field ids and ONE predicate, both derived from the
 * capability resolver that cart/quote/checkout already use. Adding a kind is a
 * data change in `product-capabilities.ts`, not an edit to this file or to the
 * dialog.
 *
 * The consequence that matters: a digital entitlement must NOT be offered
 * shipping fields, because it cannot ship. The negative control asserts that.
 */

import { resolveProductCapabilities, type ProductCapabilityInput } from "@/lib/product-capabilities";

/** Field ids the product-creation surface can show. */
export const PRODUCT_FIELD_IDS = [
  "title",
  "slug",
  "description",
  "price_cents",
  "compare_at_price_cents",
  "currency",
  "product_kind",
  "collection_id",
  "preorder",
  "unlock_level",
  "shipping_weight",
  "shipping_dimensions",
  "pu_multiplier",
  "pu_duration_hours",
  "spin_frames",
  "video_url",
  "seo_title",
  "seo_description",
  "seo_keywords",
  "gtin",
  "mpn",
  "google_product_category",
  "faq",
  "pillars",
] as const;

export type ProductFieldId = (typeof PRODUCT_FIELD_IDS)[number];

/**
 * Fields present for EVERY kind — the copy, the price, the SEO, the media.
 * These are the FR-241 groups T-014-051 marked EXISTS and they stay untouched.
 */
const UNIVERSAL: readonly ProductFieldId[] = [
  "title",
  "slug",
  "description",
  "price_cents",
  "currency",
  "product_kind",
  "collection_id",
  "spin_frames",
  "video_url",
  "seo_title",
  "seo_description",
  "seo_keywords",
  "gtin",
  "mpn",
  "google_product_category",
  "faq",
  "pillars",
];

/**
 * Fields that only make sense for a line that ships.
 *
 * `compare_at_price_cents` is NOT here: a sale price is meaningful for a digital
 * entitlement too (a discounted power-up), so gating it on shipping would be
 * wrong in the other direction.
 */
const SHIPPING_ONLY: readonly ProductFieldId[] = ["shipping_weight", "shipping_dimensions"];

/** Fields that only make sense for a line that grants an account entitlement. */
const ENTITLEMENT_ONLY: readonly ProductFieldId[] = ["pu_multiplier", "pu_duration_hours"];

/**
 * Inventory fields. `preorder` is meaningful only where a stock concept applies.
 *
 * The condition is `needsShipping || needsStockGate`, NOT `needsStockGate` alone.
 * `needsStockGate` is `physical && !preorder`, so gating on it alone would hide
 * the preorder control from a product that IS already preorder — making preorder
 * impossible to turn back off. A field that can only be set and never cleared is
 * a trap, so the gate is "does this line have inventory at all".
 *
 * `unlock_level` is the reward-ladder rung and is meaningful for anything the
 * catalog can show, so it is NOT gated here.
 */
const STOCK_GATED: readonly ProductFieldId[] = ["preorder"];

export type ProductFieldVisibility = {
  /** Field ids to render, in a stable order. */
  fields: ProductFieldId[];
  /** True when the kind is recognized. An unknown kind shows the universal set only. */
  supported: boolean;
};

/**
 * The single decision point.
 *
 * A refused/unsupported product shows the UNIVERSAL set only — never the
 * kind-specific fields, because the shape of the line is genuinely unknown and
 * guessing it is what the capability resolver refuses to do.
 */
export function visibleProductFields(
  product: ProductCapabilityInput | null | undefined,
): ProductFieldVisibility {
  const caps = resolveProductCapabilities(product);

  if (!caps.supported) {
    return { fields: [...UNIVERSAL], supported: false };
  }

  const fields = [...UNIVERSAL];

  if (caps.needsShipping) fields.push(...SHIPPING_ONLY);
  if (caps.catalogBypass) fields.push(...ENTITLEMENT_ONLY);
  // `needsStockGate || needsShipping` = "this line has inventory at all". See the
  // STOCK_GATED comment: gating on needsStockGate alone would hide the preorder
  // control from an already-preorder product, making it impossible to clear.
  if (caps.needsStockGate || caps.needsShipping) fields.push(...STOCK_GATED);

  return { fields, supported: true };
}

/** Convenience for a render guard. */
export function isProductFieldVisible(
  field: ProductFieldId,
  product: ProductCapabilityInput | null | undefined,
): boolean {
  return visibleProductFields(product).fields.includes(field);
}
