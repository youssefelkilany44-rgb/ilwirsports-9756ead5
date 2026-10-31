/**
 * Marketplace parcel export rows (TikTok Shop / Shopee batch upload).
 *
 * Template-driven by design: each format is a versioned column map. When the
 * real seller-centre template arrives, add `tiktok.v2` next to `v1` and switch
 * the default — no rewrite, and the old file stays reproducible.
 *
 * Strict by design (Spec 027 US4): a marketplace row is either fully backed by
 * source data or refused with structured reasons. Nothing is defaulted,
 * generated or clamped:
 *  - no SKU is invented from a slug or variant label;
 *  - a missing price is not 0.00;
 *  - a missing stock is not 0 (a real 0 is fine);
 *  - a non-MYR price is not exported under a MYR header;
 *  - a missing image is not a blank cell;
 *  - incomplete parcel data is refused, never zero-filled.
 *
 * Digital goods never appear. One row per real variant; a physical product
 * with no variant has no SKU or stock truth, so it is refused with a reason.
 *
 * Pure module: the workbook writer and the server function consume this.
 */
import {
  formatMissingFields,
  gramsToKg,
  needsParcel,
  resolveParcel,
  type ParcelFieldKey,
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

/** Every reason a marketplace row can be refused. */
export type ParcelRejectionReason = "sku" | "price" | "stock" | "currency" | "image" | "parcel";

export const PARCEL_REJECTION_LABELS: Record<ParcelRejectionReason, string> = {
  sku: "Missing SKU",
  price: "Missing price",
  stock: "Missing stock",
  currency: "Currency must be MYR",
  image: "Missing image",
  parcel: "Missing parcel data",
};

export type ParcelRejection = {
  product: string;
  /** The real SKU, or "" when the row has none. Never generated. */
  sku: string;
  reasons: ParcelRejectionReason[];
  /** One human line for the Rejected sheet. */
  reason: string;
};

export type ParcelExportScope = {
  /** Items handed to the builder after the server's scope query. */
  products: number;
  physicalProducts: number;
  /** Physical rows attempted: one per variant, or one for a variantless product. */
  variantRows: number;
  digitalExcluded: number;
};

export type ParcelExportResult = {
  format: ParcelExportFormat;
  version: string;
  /** Until the real seller-centre workbooks are compared. */
  templateStatus: "provisional";
  columns: string[];
  rows: ParcelExportRow[];
  rejected: ParcelRejection[];
  scope: ParcelExportScope;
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

/** Only a real SKU is accepted. Nothing is derived from the slug or label. */
function realSku(variant: ParcelExportVariant | null): string {
  return variant?.sku?.trim() ?? "";
}

function priceCents(
  product: ParcelExportProduct,
  variant: ParcelExportVariant | null,
): number | null {
  const cents = variant?.price_cents ?? product.price_cents;
  if (typeof cents !== "number" || !Number.isFinite(cents) || !Number.isInteger(cents)) {
    return null;
  }
  return cents > 0 ? cents : null;
}

function stockValue(variant: ParcelExportVariant | null): number | null {
  const stock = variant?.stock;
  if (typeof stock !== "number" || !Number.isFinite(stock) || !Number.isInteger(stock)) {
    return null;
  }
  return stock >= 0 ? stock : null;
}

function isMyr(product: ParcelExportProduct): boolean {
  return (product.currency ?? "").trim().toUpperCase() === "MYR";
}

/** The structured reasons this row cannot be exported. Empty means it can. */
function rejectionReasons(
  product: ParcelExportProduct,
  variant: ParcelExportVariant | null,
  missingParcel: ParcelFieldKey[],
): ParcelRejectionReason[] {
  const reasons: ParcelRejectionReason[] = [];
  if (!realSku(variant)) reasons.push("sku");
  if (priceCents(product, variant) == null) reasons.push("price");
  if (stockValue(variant) == null) reasons.push("stock");
  if (!isMyr(product)) reasons.push("currency");
  if (!primaryImage(product)) reasons.push("image");
  if (missingParcel.length > 0) reasons.push("parcel");
  return reasons;
}

export function formatRejectionReasons(
  reasons: readonly ParcelRejectionReason[],
  missingParcel: readonly ParcelFieldKey[] = [],
): string {
  return reasons
    .map((reason) =>
      reason === "parcel" && missingParcel.length > 0
        ? `Missing parcel: ${formatMissingFields(missingParcel)}`
        : PARCEL_REJECTION_LABELS[reason],
    )
    .join(" · ");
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
 * one attempted row and is refused for the SKU/stock truth it cannot have.
 * Non-physical products never appear and are counted as excluded.
 */
export function buildParcelExport(
  items: readonly ParcelExportItem[],
  format: ParcelExportFormat,
): ParcelExportResult {
  const template = TEMPLATES[format];
  const rows: ParcelExportRow[] = [];
  const rejected: ParcelRejection[] = [];
  const scope: ParcelExportScope = {
    products: items.length,
    physicalProducts: 0,
    variantRows: 0,
    digitalExcluded: 0,
  };

  for (const item of items) {
    const { product } = item;
    if (!needsParcel(product)) {
      scope.digitalExcluded += 1;
      continue;
    }
    scope.physicalProducts += 1;

    const variants: Array<ParcelExportVariant | null> =
      item.variants.length > 0 ? [...item.variants] : [null];
    scope.variantRows += variants.length;

    for (const variant of variants) {
      const sku = realSku(variant);
      const { parcel, missing } = resolveParcel(product, variant);
      const reasons = rejectionReasons(product, variant, missing);

      if (reasons.length > 0 || !parcel) {
        rejected.push({
          product: product.title,
          sku,
          reasons,
          reason: formatRejectionReasons(reasons, missing),
        });
        continue;
      }

      const cents = priceCents(product, variant)!;
      const ctx: RowContext = {
        product,
        variant,
        sku,
        price: (cents / 100).toFixed(2),
        stock: stockValue(variant)!,
        parcel,
        image: primaryImage(product),
      };

      const row: ParcelExportRow = {};
      for (const column of template.columns) row[column.header] = column.value(ctx);
      rows.push(row);
    }
  }

  return {
    format,
    version: template.version,
    templateStatus: "provisional",
    columns: template.columns.map((c) => c.header),
    rows,
    rejected,
    scope,
  };
}
