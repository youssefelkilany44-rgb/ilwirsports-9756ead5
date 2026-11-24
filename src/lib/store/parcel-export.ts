/**
 * Marketplace parcel export rows (TikTok Shop / Shopee batch upload).
 *
 * Template-driven by design: each format is a versioned column map.
 * Spec 028 T081-T082 upgrades TikTok and Shopee to v2 seller-centre parity:
 *  - TikTok: 44 columns, Row 6 data start, weight in grams.
 *  - Shopee: 42 columns, Row 7 data start, weight in kg.
 *  - Public 1200px images (main + up to 8).
 *  - Category/HS/tax codes from products.metadata (never invented).
 *  - templateStatus "tiktok.v2" / "shopee.v2".
 *  - Always include "Rejected" worksheet.
 *
 * Strict by design: a marketplace row is either fully backed by
 * source data or refused with structured reasons.
 */
import {
  formatMissingFields,
  getParcel,
  gramsToKg,
  needsParcel,
  type ParcelFieldKey,
  type ParcelFields,
  type ParcelProduct,
} from "./parcel";
import { sellerCategoryPreflight } from "./marketplace-category-preflight";
import {
  buildMarketplaceKeyedRecord,
  mapShopeeRow,
  mapTikTokRow,
  SHOPEE_V2_COLUMNS,
  TIKTOK_V2_COLUMNS,
  toPublic1200ImageUrl,
  type MarketplaceRowContext,
} from "./marketplace-template";

export type ParcelExportFormat = "tiktok" | "shopee";

export type ParcelExportVariant = Partial<ParcelFields> & {
  id?: string | null;
  sku?: string | null;
  gtin?: string | null;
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
  metadata?: Record<string, unknown> | null;
};

export type ParcelExportItem = {
  product: ParcelExportProduct;
  variants: ParcelExportVariant[];
};

export type ParcelExportRow = Record<string, string | number>;

/** Every reason a marketplace row can be refused. */
export type ParcelRejectionReason = "sku" | "price" | "stock" | "currency" | "image" | "parcel" | "category" | "digital" | "seller_template" | "seller_attribute" | "media_rights" | "shipping_channel";

export const PARCEL_REJECTION_LABELS: Record<ParcelRejectionReason, string> = {
  sku: "Missing SKU",
  price: "Missing price",
  stock: "Missing stock",
  currency: "Currency must be MYR",
  image: "Missing image",
  parcel: "Missing parcel data",
  category: "Missing verified marketplace-specific category ID",
  digital: "Digital product is not upload-ready for this marketplace",
  seller_template: "Missing reviewed category-specific seller template",
  seller_attribute: "Missing mandatory seller category attribute",
  media_rights: "Image copyright/usage permission not verified",
  shipping_channel: "Seller account shipping options unverified",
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
  templateStatus: "tiktok.v2" | "shopee.v2" | "provisional";
  columns: string[];
  rows: ParcelExportRow[];
  rawRows: Array<Array<string | number | null | undefined>>;
  keyedRows: Array<Record<string, string | number | null | undefined>>;
  rejected: ParcelRejection[];
  scope: ParcelExportScope;
};

function variantLabel(variant: ParcelExportVariant | null): string {
  if (!variant) return "";
  return [variant.size, variant.color].filter(Boolean).join(" / ");
}

function extractImages(product: ParcelExportProduct): string[] {
  const images: string[] = [];
  const primary = toPublic1200ImageUrl(product.primary_image);
  if (primary) {
    images.push(primary);
  }
  const additional = [...(product.product_images ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((img) => toPublic1200ImageUrl(img.url))
    .filter((url) => Boolean(url) && !images.includes(url));
  images.push(...additional);
  return images;
}

function primaryImage(product: ParcelExportProduct): string {
  const imgs = extractImages(product);
  return imgs[0] ?? "";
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
function verifiedCategory(product: ParcelExportProduct, format: ParcelExportFormat): boolean {
  const meta = product.metadata ?? {};
  const root = meta.marketplace;
  const marketplace = root && typeof root === "object"
    ? (root as Record<string, unknown>)[format]
    : null;
  const platform = marketplace && typeof marketplace === "object"
    ? marketplace as Record<string, unknown>
    : {};
  const raw = platform.category_id ?? platform.category_code ?? meta[`${format}_category_id`];
  const category = typeof raw === "number" && Number.isSafeInteger(raw)
    ? String(raw)
    : typeof raw === "string" ? raw.trim() : "";
  return /^\d{3,24}$/.test(category);
}

function rejectionReasons(
  product: ParcelExportProduct,
  variant: ParcelExportVariant | null,
  missingParcel: ParcelFieldKey[],
  format: ParcelExportFormat,
): ParcelRejectionReason[] {
  const reasons: ParcelRejectionReason[] = [];
  if (!realSku(variant)) reasons.push("sku");
  if (priceCents(product, variant) == null) reasons.push("price");
  if (stockValue(variant) == null) reasons.push("stock");
  if (!isMyr(product)) reasons.push("currency");
  if (!primaryImage(product)) reasons.push("image");
  if (missingParcel.length > 0) reasons.push("parcel");
  if (!verifiedCategory(product, format)) reasons.push("category");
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

export function parcelTemplate(format: ParcelExportFormat): {
  version: "tiktok.v2" | "shopee.v2";
  columns: ReadonlyArray<{ col: string; key: string; header: string }>;
} {
  return format === "tiktok"
    ? { version: "tiktok.v2", columns: TIKTOK_V2_COLUMNS }
    : { version: "shopee.v2", columns: SHOPEE_V2_COLUMNS };
}

/**
 * Build the export. One row per variant; a physical product with no variants is
 * one attempted row and is refused for the SKU/stock truth it cannot have.
 * Non-physical products never appear and are counted as excluded.
 */
export function buildParcelExport(
  items: readonly ParcelExportItem[],
  format: ParcelExportFormat,
  options: { requireSellerCategoryReview?: boolean } = {},
): ParcelExportResult {
  const version = format === "tiktok" ? "tiktok.v2" : "shopee.v2";
  const templateStatus = version;
  const colDefs = format === "tiktok" ? TIKTOK_V2_COLUMNS : SHOPEE_V2_COLUMNS;
  const columns = colDefs.map((c) => c.header);

  const rows: ParcelExportRow[] = [];
  const rawRows: Array<Array<string | number | null | undefined>> = [];
  const keyedRows: Array<Record<string, string | number | null | undefined>> = [];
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
      rejected.push({
        product: product.title,
        sku: "",
        reasons: ["digital"],
        reason: format === "tiktok"
          ? "Virtual/digital downloads are unsupported on TikTok Shop Malaysia"
          : "Digital item: verify an approved Shopee category and fulfilment route; not an upload-ready physical listing",
      });
      continue;
    }
    scope.physicalProducts += 1;

    const variants: Array<ParcelExportVariant | null> =
      item.variants.length > 0 ? [...item.variants] : [null];
    scope.variantRows += variants.length;

    for (const variant of variants) {
      const sku = realSku(variant);
      const { parcel, missing } = getParcel(product, variant);
      const reasons = rejectionReasons(product, variant, missing, format);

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
      const price = (cents / 100).toFixed(2);
      const stock = stockValue(variant)!;
      const images = extractImages(product);

      const mktCtx: MarketplaceRowContext = {
        product,
        variant,
        sku,
        price,
        stock,
        parcel,
        images,
      };

      const keyed = buildMarketplaceKeyedRecord(format, mktCtx);
      if (options.requireSellerCategoryReview) {
        const sourceProblems = sellerCategoryPreflight(format, product, keyed);
        if (sourceProblems.length) {
          rejected.push({
            product: product.title, sku,
            reasons: sourceProblems.map((problem) => problem.code),
            reason: sourceProblems.map((problem) => problem.reason).join(" · "),
          });
          continue;
        }
      }
      keyedRows.push(keyed);

      const rawRow = format === "tiktok" ? mapTikTokRow(mktCtx) : mapShopeeRow(mktCtx);
      rawRows.push(rawRow);

      // Populate v2 Seller Centre headers plus canonical v1 field aliases so
      // structured consumers/inspectors can read either without fragility.
      const rowObj: ParcelExportRow = {};
      colDefs.forEach((cd, idx) => {
        rowObj[cd.header] = rawRow[idx] ?? "";
      });
      if (format === "tiktok") {
        rowObj["Product Name"] = product.title;
        rowObj["SKU"] = sku;
        rowObj["Variant"] = variantLabel(variant);
        rowObj["Price (MYR)"] = price;
        rowObj["Stock"] = stock;
        rowObj["Package Weight (kg)"] = gramsToKg(parcel.weight_g);
        rowObj["Package Length (cm)"] = parcel.length_cm;
        rowObj["Package Width (cm)"] = parcel.width_cm;
        rowObj["Package Height (cm)"] = parcel.height_cm;
        rowObj["Description"] = product.description ?? "";
        rowObj["Main Image URL"] = images[0] ?? "";
      } else {
        rowObj["Parent SKU"] = (product.slug ?? product.id).toUpperCase();
        rowObj["Variation"] = variantLabel(variant);
        rowObj["Weight (kg)"] = gramsToKg(parcel.weight_g);
        rowObj["Package Length (cm)"] = parcel.length_cm;
        rowObj["Package Width (cm)"] = parcel.width_cm;
        rowObj["Package Height (cm)"] = parcel.height_cm;
        rowObj["Description"] = product.description ?? "";
        rowObj["Image URL"] = images[0] ?? "";
      }
      rows.push(rowObj);
    }
  }

  return {
    format,
    version,
    templateStatus,
    columns,
    rows,
    rawRows,
    keyedRows,
    rejected,
    scope,
  };
}
