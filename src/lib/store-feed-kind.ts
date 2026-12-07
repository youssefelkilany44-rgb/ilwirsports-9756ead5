/**
 * Merchant feed kind eligibility.
 *
 * The public product catalogue (store_public_products) carries both physical
 * merchandise and digital `power_up` account entitlements (XP boosts). The
 * Google Merchant, Meta Catalog and TikTok Catalog feeds are shopping surfaces
 * for shippable physical goods only. A `power_up` is an account-bound digital
 * entitlement with no shipping, condition, size or GTIN, so exporting it into a
 * physical shopping feed is a channel-policy and data-correctness defect.
 *
 * The launch product_kind domain is fixed at the database level
 * (products_product_kind_check, widened by later migrations to the catalogue
 * kinds), and only `physical` is feed-eligible today. Any future
 * feed-eligible kind must be added here deliberately, never inferred.
 */
export const MERCHANT_FEED_ELIGIBLE_KINDS = ["physical"] as const;

export type MerchantFeedEligibleKind = (typeof MERCHANT_FEED_ELIGIBLE_KINDS)[number];

/**
 * True only for product kinds that may appear in external shopping feeds.
 *
 * A null/undefined kind defaults to eligible: a legacy row that predates the
 * product_kind column is a physical product, and the historical feed behaviour
 * treated it as shippable. This never widens eligibility to `power_up`, which is
 * an explicit non-null string and is always excluded. Unknown non-string values
 * are rejected rather than guessed.
 */
export function isMerchantFeedEligibleKind(kind: unknown): boolean {
  if (kind == null) return true;
  if (typeof kind !== "string") return false;
  return (MERCHANT_FEED_ELIGIBLE_KINDS as readonly string[]).includes(kind);
}
