/**
 * Spec037 A06: category-specific LOCAL seller preflight.
 * A valid workbook is not Seller Centre acceptance; categories and mandatory
 * attributes vary by channel/merchant/version. Never pretend a generic column
 * map is a validated category template.
 *
 * merchant.metadata.marketplace.<format>.seller_template_review is an explicit
 * operator review receipt, NOT proof that any provider accepted the upload:
 * {
 *   category_id: "12345",
 *   template_filename: "tiktok-20261024.xlsx",
 *   reviewed_at: "2026-11-24T00:00:00Z",
 *   required_keys: ["product_property/100701"],
 *   image_rights_cleared: true,
 *   shipping_verified: true
 * }
 */
import type { MarketplaceFormat, MarketplaceProductInput } from "./marketplace-template";
import { SHOPEE_V2_COLUMNS, TIKTOK_V2_COLUMNS } from "./marketplace-template";

export type SellerCategoryRejection = {
  code: "seller_template" | "seller_attribute" | "media_rights" | "shipping_channel";
  reason: string;
};

const OFFICIAL_TEMPLATE_FILE: Record<MarketplaceFormat, string> = {
  tiktok: "tiktok-20261024.xlsx",
  shopee: "shopee-2026-10-29.xlsx",
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export function sellerCategoryPreflight(
  format: MarketplaceFormat,
  product: MarketplaceProductInput,
  mapped: Readonly<Record<string, string | number | null | undefined>>,
): SellerCategoryRejection[] {
  const root = object(product.metadata);
  const market = object(object(root.marketplace)[format]);
  const review = object(market.seller_template_review);
  const categoryKey = format === "tiktok" ? "category" : "ps_category|0|0";
  const category = String(mapped[categoryKey] ?? "");
  const templateFile = OFFICIAL_TEMPLATE_FILE[format];
  const reviewedAt = typeof review.reviewed_at === "string" ? Date.parse(review.reviewed_at) : NaN;
  const validReview = review.category_id === category
    && review.template_filename === templateFile
    && Number.isFinite(reviewedAt)
    && reviewedAt <= Date.now() && reviewedAt > 0
    && Array.isArray(review.required_keys) && review.required_keys.length > 0
    && review.required_keys.length <= 40
    && new Set(review.required_keys).size === review.required_keys.length;

  const failures: SellerCategoryRejection[] = [];
  if (!validReview) {
    failures.push({
      code: "seller_template",
      reason: `${format.toUpperCase()} MY category ${category || "(unknown)"}: no verified category-selected seller template/mandatory-field review for ${templateFile}. Download the live category template and explicitly record its required keys. XLSX creation alone is not seller acceptance.`,
    });
  } else {
    // The bundled column map has a literal-key union; persisted seller review
    // metadata is untrusted runtime text, so compare it against a string-key Set.
    const allowed = new Set<string>(
      (format === "tiktok" ? TIKTOK_V2_COLUMNS : SHOPEE_V2_COLUMNS).map((column) => column.key),
    );
    const required = review.required_keys as unknown[];
    for (const key of required) {
      const field = typeof key === "string" ? key : "";
      if (!allowed.has(field)) {
        failures.push({
          code: "seller_attribute",
          reason: `${format.toUpperCase()} MY category ${category}: required seller field ${field || "(invalid)"} is not mapped in bundled ${templateFile}. Regenerate the template mapping before export.`,
        });
        continue;
      }
      const value = mapped[field];
      if (value == null || String(value).trim() === "") {
        failures.push({
          code: "seller_attribute",
          reason: `${format.toUpperCase()} MY category ${category}: required seller field ${field} has no owner-verified value.`,
        });
      }
    }
  }
  if (review.image_rights_cleared !== true) {
    failures.push({
      code: "media_rights",
      reason: "Commercial photo reuse rights are not confirmed for this seller listing; use a licensed ILWIR image.",
    });
  }
  const shippingChannelKeys = SHOPEE_V2_COLUMNS.filter((column) =>
    column.key.startsWith("channel_id."),
  ).map((column) => column.key);
  const shippingValid = format === "tiktok"
    ? typeof mapped.delivery === "string" && mapped.delivery.trim().length > 0
    : shippingChannelKeys.some((key) => String(mapped[key] ?? "").trim() === "On") &&
      shippingChannelKeys.every((key) =>
        ["", "On", "Off"].includes(String(mapped[key] ?? "").trim()));
  if (review.shipping_verified !== true || !shippingValid) {
    failures.push({
      code: "shipping_channel",
      reason: `${format.toUpperCase()} MY shipping/delivery is not confirmed against this category: ${format === "tiktok" ? "provide explicit Delivery options" : "enable a real available Shopee channel in metadata.marketplace.shopee.shipping_channels"} and verify seller account settings.`,
    });
  }
  return failures;
}
