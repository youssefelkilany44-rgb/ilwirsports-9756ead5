/**
 * Spec 037 A08/A10 — safe, typed merchant catalogue projection.
 * Staff-only caller supplies rows from the canonical products table.
 * This deliberately excludes supplier stock/price claims and raw metadata
 * (which can contain integration provenance and private fulfilment details).
 */
import { z } from "zod";
import { resolveCapabilities, type CatalogueKind } from "@/lib/product-capabilities";
import { categoryOf, type MerchandiseCategory } from "@/lib/store-category";

const summaryVariantSchema = z.object({
  id: z.string().uuid(),
  sku: z.string().nullable().optional(),
  size: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  stock: z.number().int().nullable().optional(),
  reserved: z.number().int().nullable().optional(),
  price_cents: z.number().int().nonnegative().nullable().optional(),
});
const summaryImageSchema = z.object({
  id: z.string().uuid(),
  url: z.string().nullable().optional(),
  alt: z.string().nullable().optional(),
});
export const catalogueSummarySourceSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  slug: z.string(),
  product_kind: z.enum(["physical", "digital_download", "power_up", "external_link"]),
  price_cents: z.number().int().nonnegative(),
  currency: z.enum(["MYR", "SGD", "USD"]),
  is_active: z.boolean(),
  status: z.string(),
  catalog_visible: z.boolean().nullable().optional(),
  archived_at: z.string().nullable().optional(),
  publish_at: z.string().nullable().optional(),
  draft_of: z.string().nullable().optional(),
  collection_id: z.string().nullable().optional(),
  weight_g: z.number().int().nullable().optional(),
  delivery_method: z.string().nullable().optional(),
  fulfillment_type: z.string().nullable().optional(),
  billing_model: z.string().nullable().optional(),
  inventory_policy: z.string().nullable().optional(),
  payment_policy: z.string().nullable().optional(),
  preorder: z.boolean().nullable().optional(),
  external_url: z.string().nullable().optional(),
  download_limit: z.number().int().nullable().optional(),
  free_claim_limit: z.number().int().nullable().optional(),
  video_url: z.string().nullable().optional(),
  metadata: z.record(z.unknown()).nullable().optional(),
  product_variants: z.array(summaryVariantSchema).default([]),
  product_images: z.array(summaryImageSchema).default([]),
});
export type CatalogueSummarySource = z.infer<typeof catalogueSummarySourceSchema>;
export type CatalogueMerchantSummary = {
  id: string;
  title: string;
  slug: string;
  kind: CatalogueKind;
  status: "draft" | "scheduled" | "published" | "archived";
  visible_to_public: boolean;
  price_cents: number;
  currency: "MYR" | "SGD" | "USD";
  collection_id: string | null;
  /** Controlled merchandise family; distinct from kind and collection. */
  merchandise_category: MerchandiseCategory | null;
  billing_model: string;
  fulfillment_type: string;
  delivery_method: string;
  inventory_policy: string;
  capability_supported: boolean;
  publish_at: string | null;
  variants_count: number;
  skus_count: number;
  variants_out_of_stock: number | null;
  verified_available_units: number | null;
  inventory_confidence: "verified_local" | "not_stock_gated" | "unknown";
  images_count: number;
  image_alt_missing_count: number;
  has_video: boolean;
  has_external_link: boolean;
  has_digital_delivery_policy: boolean;
  free_claim_limit: number | null;
  download_limit: number | null;
  weight_g: number | null;
};

export function summarizeMerchantProduct(source: unknown): CatalogueMerchantSummary {
  const row = catalogueSummarySourceSchema.parse(source);
  const caps = resolveCapabilities(row.product_kind, {
    fulfillment_type: row.fulfillment_type ?? undefined,
    billing_model: row.billing_model ?? undefined,
    delivery_method: row.delivery_method ?? undefined,
    inventory_policy: row.inventory_policy ?? undefined,
    payment_policy: row.payment_policy ?? undefined,
    preorder: row.preorder ?? false,
  });
  const status =
    row.archived_at || row.status === "archived"
      ? "archived"
      : row.status === "published" && row.is_active
        ? "published"
        : row.publish_at && Date.parse(row.publish_at) > Date.now()
          ? "scheduled"
          : "draft";
  const stockGated = caps.needsStockGate;
  const validStock =
    row.product_variants.length > 0 &&
    row.product_variants.every(
      (variant) =>
        Number.isSafeInteger(variant.stock) &&
        Number.isSafeInteger(variant.reserved) &&
        (variant.stock ?? -1) >= 0 &&
        (variant.reserved ?? -1) >= 0 &&
        (variant.reserved ?? Infinity) <= (variant.stock ?? -1),
    );
  const available =
    stockGated && validStock
      ? row.product_variants.reduce(
          (sum, variant) => sum + (variant.stock ?? 0) - (variant.reserved ?? 0),
          0,
        )
      : null;
  const outOfStock =
    stockGated && validStock
      ? row.product_variants.filter(
          (variant) => (variant.stock ?? 0) - (variant.reserved ?? 0) <= 0,
        ).length
      : null;
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    kind: row.product_kind,
    status,
    visible_to_public: status === "published" && row.catalog_visible === true && !row.draft_of,
    price_cents: row.price_cents,
    currency: row.currency,
    collection_id: row.collection_id ?? null,
    merchandise_category: row.product_kind === "physical" &&
      ["jersey", "hoodie", "short", "sock", "accessory"].includes(categoryOf(row))
      ? categoryOf(row) as MerchandiseCategory : null,
    billing_model: caps.billingModel ?? "indeterminate",
    fulfillment_type: caps.fulfillmentType ?? "indeterminate",
    delivery_method: caps.deliveryMethod ?? "indeterminate",
    inventory_policy: caps.inventoryPolicy ?? "indeterminate",
    capability_supported: caps.supported,
    publish_at: row.publish_at ?? null,
    variants_count: row.product_variants.length,
    skus_count: row.product_variants.filter((variant) => Boolean(variant.sku?.trim())).length,
    variants_out_of_stock: outOfStock,
    verified_available_units: available,
    inventory_confidence: stockGated
      ? validStock
        ? "verified_local"
        : "unknown"
      : "not_stock_gated",
    images_count: row.product_images.filter((image) => Boolean(image.url)).length,
    image_alt_missing_count: row.product_images.filter(
      (image) => Boolean(image.url) && !image.alt?.trim(),
    ).length,
    has_video: Boolean(row.video_url),
    has_external_link: row.product_kind === "external_link" && Boolean(row.external_url),
    has_digital_delivery_policy:
      row.product_kind === "digital_download" && caps.deliveryMethod === "download",
    free_claim_limit: row.free_claim_limit ?? null,
    download_limit: row.download_limit ?? null,
    weight_g: row.weight_g ?? null,
  };
}
