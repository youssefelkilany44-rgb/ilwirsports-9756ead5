/**
 * Marketplace parcel export rows (TikTok Shop / Shopee batch upload).
 *
 * Template-driven by design: each format is a versioned column map. When the
 * real seller-centre template arrives, add `tiktok.v2` next to `v1` and switch
 * the default — no rewrite, and the old file stays reproducible.
 *
 * Incomplete physical SKUs are excluded and reported, never exported with a
 * zero weight. Digital goods are excluded entirely.
 *
 * Pure module: the workbook writer and the server function consume this.
 */
import {
  formatMissingFields,
  gramsToKg,
  needsParcel,
  resolveParcel,
  type ParcelFields,
  type ParcelProduct,
} from "./parcel";

export type ParcelExportFormat = "tiktok" | "shopee";

export type ParcelExportVariant = Partial<ParcelFields> & {
  id?: string | null;
  sku?: string | null;
  size?: string | null;
  color?: string | null;
  stock?: number | null;
  price_cents?: number | null;
};

export type ParcelExportProduct = ParcelProduct & {
  description?: string | null;
  price_cents?: number | null;
  currency?: string | null;
  primary_image?: string | null;
  product_images?: Array<{ url?: string | null; position?: number | null }> | null;
};

export type ParcelExportItem = {
  product: ParcelExportProduct;
  variants: ParcelExportVariant[];
};

export type ParcelExportRow = Record<string, string | number>;

export type ParcelRejection = {
  product: string;
  sku: string;
  reason: string;
};

export type ParcelExportResult = {
  format: ParcelExportFormat;
  version: string;
  columns: string[];
  rows: ParcelExportRow[];
  rejected: ParcelRejection[];
};

type RowContext = {
  product: ParcelExportProduct;
  variant: ParcelExportVariant | null;
  sku: string;
  price: string;
  stock: number;
  parcel: { weight_g: number; length_cm: number; width_cm: number; height_cm: number };
  image: string;
};

type ColumnSpec = { header: string; value: (ctx: RowContext) => string | number };

function priceString(product: ParcelExportProduct, variant: ParcelExportVariant | null): string {
  const cents = variant?.price_cents ?? product.price_cents ?? 0;
  return (cents / 100).toFixed(2);
}

function variantLabel(variant: ParcelExportVariant | null): string {
  if (!variant) return "";
  return [variant.size, variant.color].filter(Boolean).join(" / ");
}

function primaryImage(product: ParcelExportProduct): string {
  if (product.primary_image) return product.primary_image;
  const images = [...(product.product_images ?? [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
  return images[0]?.url ?? "";
}

function baseSku(product: ParcelExportProduct, variant: ParcelExportVariant | null, index: number): string {
  const own = variant?.sku?.trim();
  if (own) return own;
  const slug = (product.slug ?? product.id).trim();
  const suffix = variantLabel(variant).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (suffix) return `${slug}-${suffix}`.toUpperCase();
  return index === 0 ? slug.toUpperCase() : `${slug}-${index + 1}`.toUpperCase();
}

/**
 * TikTok Shop seller-centre batch upload — v1.
 * Weight is kilograms (3 decimals); dimensions are centimetres.
 */
const TIKTOK_V1: ColumnSpec[] = [
  { header: "Product Name", value: (c) => c.product.title },
  { header: "SKU", value: (c) => c.sku },
  { header: "Variant", value: (c) => variantLabel(c.variant) },
  { header: "Price (MYR)", value: (c) => c.price },
  { header: "Stock", value: (c) => c.stock },
  { header: "Package Weight (kg)", value: (c) => gramsToKg(c.parcel.weight_g) },
  { header: "Package Length (cm)", value: (c) => c.parcel.length_cm },
  { header: "Package Width (cm)", value: (c) => c.parcel.width_cm },
  { header: "Package Height (cm)", value: (c) => c.parcel.height_cm },
  { header: "Description", value: (c) => c.product.description ?? "" },
  { header: "Main Image URL", value: (c) => c.image },
];

/** Shopee mass-upload — v1. Same facts, Shopee's column names. */
const SHOPEE_V1: ColumnSpec[] = [
  { header: "Product Name", value: (c) => c.product.title },
  { header: "Parent SKU", value: (c) => (c.product.slug ?? c.product.id).toUpperCase() },
  { header: "SKU", value: (c) => c.sku },
  { header: "Variation", value: (c) => variantLabel(c.variant) },
  { header: "Price", value: (c) => c.price },
  { header: "Stock", value: (c) => c.stock },
  { header: "Weight (kg)", value: (c) => gramsToKg(c.parcel.weight_g) },
  { header: "Package Length (cm)", value: (c) => c.parcel.length_cm },
  { header: "Package Width (cm)", value: (c) => c.parcel.width_cm },
  { header: "Package Height (cm)", value: (c) => c.parcel.height_cm },
  { header: "Description", value: (c) => c.product.description ?? "" },
  { header: "Image URL", value: (c) => c.image },
];

const TEMPLATES: Record<ParcelExportFormat, { version: string; columns: ColumnSpec[] }> = {
  tiktok: { version: "tiktok.v1", columns: TIKTOK_V1 },
  shopee: { version: "shopee.v1", columns: SHOPEE_V1 },
};

export function parcelTemplate(format: ParcelExportFormat): { version: string; columns: ColumnSpec[] } {
  return TEMPLATES[format];
}

/**
 * Build the export. One row per variant; a physical product with no variants is
 * one row. Non-physical products never appear.
 */
export function buildParcelExport(
  items: readonly ParcelExportItem[],
  format: ParcelExportFormat,
): ParcelExportResult {
  const template = TEMPLATES[format];
  const rows: ParcelExportRow[] = [];
  const rejected: ParcelRejection[] = [];

  for (const item of items) {
    const { product } = item;
    if (!needsParcel(product)) continue;

    const variants: Array<ParcelExportVariant | null> =
      item.variants.length > 0 ? [...item.variants] : [null];

    variants.forEach((variant, index) => {
      const sku = baseSku(product, variant, index);
      const { parcel, missing } = resolveParcel(product, variant);

      if (!parcel) {
        rejected.push({
          product: product.title,
          sku,
          reason: `Missing ${formatMissingFields(missing)}`,
        });
        return;
      }

      const ctx: RowContext = {
        product,
        variant,
        sku,
        price: priceString(product, variant),
        stock: Math.max(0, Math.trunc(variant?.stock ?? 0)),
        parcel,
        image: primaryImage(product),
      };

      const row: ParcelExportRow = {};
      for (const column of template.columns) row[column.header] = column.value(ctx);
      rows.push(row);
    });
  }

  return {
    format,
    version: template.version,
    columns: template.columns.map((c) => c.header),
    rows,
    rejected,
  };
}
