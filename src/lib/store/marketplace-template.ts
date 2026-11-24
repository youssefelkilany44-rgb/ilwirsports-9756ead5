/**
 * Marketplace template parity engine for TikTok Shop and Shopee mass upload.
 *
 * Requirements (Spec 028 T081-T082):
 *  - TikTok: 44 columns (A..AR), Row 1 machine keys, Row 3 human headers,
 *    data starts at Row 6, Package weight(g) in GRAMS.
 *  - Shopee: 42 columns (A..AP), Row 1 machine keys, Row 3 human headers,
 *    data starts at Row 7, Weight in KG (gramsToKg).
 *  - Public 1200px HTTPS image URLs (main + up to 8 additional).
 *  - Category / HS / tax codes read strictly from product.metadata (never invented).
 *  - templateStatus "tiktok.v2" / "shopee.v2".
 *  - Always include "Rejected" worksheet.
 *
 * Pure module: client and server safe. Server template loader lives in
 * `marketplace-template.server.ts`.
 */
import { gramsToKg, type ResolvedParcel } from "./parcel";
import { fillMarketplaceTemplate, type RejectedEntry } from "./template-xlsx";
import { buildXlsx, type XlsxCell, type XlsxSheet } from "./xlsx-lite";

export type MarketplaceFormat = "tiktok" | "shopee";

export const TIKTOK_V2_COLUMNS = [
  { col: "A", key: "category", header: "Category" },
  { col: "B", key: "brand", header: "Brand" },
  { col: "C", key: "product_name", header: "Product name" },
  { col: "D", key: "product_description", header: "Product description" },
  { col: "E", key: "main_image", header: "Main image" },
  { col: "F", key: "image_2", header: "Image 2" },
  { col: "G", key: "image_3", header: "Image 3" },
  { col: "H", key: "image_4", header: "Image 4" },
  { col: "I", key: "image_5", header: "Image 5" },
  { col: "J", key: "image_6", header: "Image 6" },
  { col: "K", key: "image_7", header: "Image 7" },
  { col: "L", key: "image_8", header: "Product Image 8" },
  { col: "M", key: "image_9", header: "Product Image 9" },
  { col: "N", key: "property_name_1", header: "Primary variation name (theme)" },
  { col: "O", key: "property_value_1", header: "Primary variation value (option)" },
  { col: "P", key: "property_1_image", header: "Primary variation image 1" },
  { col: "Q", key: "property_name_2", header: "Secondary variation name (theme)" },
  { col: "R", key: "property_value_2", header: "Secondary variation value (option)" },
  { col: "S", key: "parcel_weight", header: "Package weight(g)" },
  { col: "T", key: "parcel_length", header: "Package length(cm)" },
  { col: "U", key: "parcel_width", header: "Package width(cm)" },
  { col: "V", key: "parcel_height", header: "Package height(cm)" },
  { col: "W", key: "delivery", header: "Delivery options" },
  { col: "X", key: "price", header: "Retail Price (Local Currency)" },
  { col: "Y", key: "quantity", header: "Quantity" },
  { col: "Z", key: "seller_sku", header: "Seller SKU" },
  { col: "AA", key: "size_chart", header: "Size Chart" },
  { col: "AB", key: "cod", header: "Choose whether to support cash on delivery. " },
  { col: "AC", key: "product_property/100107", header: "Warranty type" },
  { col: "AD", key: "product_property/100347", header: "Quantity per pack" },
  { col: "AE", key: "product_property/100397", header: "Season" },
  { col: "AF", key: "product_property/100409", header: "Clothing type" },
  { col: "AG", key: "product_property/100411", header: "Bra style" },
  { col: "AH", key: "product_property/100445", header: "Gender" },
  { col: "AI", key: "product_property/100495", header: "Warranty duration" },
  { col: "AJ", key: "product_property/100516", header: "Length" },
  { col: "AK", key: "product_property/100662", header: "Age group" },
  { col: "AL", key: "product_property/100667", header: "Sports equipment type" },
  { col: "AM", key: "product_property/100681", header: "Fitness machine type" },
  { col: "AN", key: "product_property/100701", header: "Material" },
  { col: "AO", key: "product_property/100751", header: "Shuttlecocks type" },
  { col: "AP", key: "product_property/101087", header: "MDA approved" },
  { col: "AQ", key: "product_property/101734", header: "Contains dangerous goods?" },
  { col: "AR", key: "qualification/8657871234325984516", header: "Malaysia Product Safety & Quality Certification" },
] as const;

export const SHOPEE_V2_COLUMNS = [
  { col: "A", key: "ps_category|0|0", header: "Category" },
  { col: "B", key: "ps_product_name|1|0", header: "Product Name" },
  { col: "C", key: "ps_product_description|1|0", header: "Product Description" },
  { col: "D", key: "ps_maximum_purchase_quantity|0|0", header: "Maximum Purchase Quantity" },
  { col: "E", key: "ps_maximum_purchase_quantity_start_date|0|0", header: "Maximum Purchase Quantity - Start Date" },
  { col: "F", key: "ps_maximum_purchase_quantity_time_period|0|0", header: "Maximum Purchase Quantity - Time Period (in Days)" },
  { col: "G", key: "ps_maximum_purchase_quantity_end_date|0|0", header: "Maximum Purchase Quantity - End Date" },
  { col: "H", key: "ps_minimum_purchase_quantity|0|0", header: "Minimum Purchase Quantity" },
  { col: "I", key: "ps_sku_parent_short|0|0", header: "Parent SKU" },
  { col: "J", key: "ps_dangerous_goods|0|0", header: "Dangerous Goods" },
  { col: "K", key: "et_title_variation_integration_no|0|0", header: "Variation Integration No." },
  { col: "L", key: "et_title_variation_1|0|0", header: "Variation Name1" },
  { col: "M", key: "et_title_option_for_variation_1|0|0", header: "Option for Variation 1" },
  { col: "N", key: "et_title_image_per_variation|0|3", header: "Image per Variation" },
  { col: "O", key: "et_title_variation_2|0|0", header: "Variation Name2" },
  { col: "P", key: "et_title_option_for_variation_2|0|0", header: "Option for Variation 2" },
  { col: "Q", key: "ps_price|1|1", header: "Price" },
  { col: "R", key: "ps_stock|0|1", header: "Stock" },
  { col: "S", key: "ps_sku_short|0|0", header: "SKU" },
  { col: "T", key: "ps_new_size_chart|0|1", header: "Size Chart Template" },
  { col: "U", key: "et_title_size_chart|0|3", header: "Size Chart Image" },
  { col: "V", key: "ps_gtin_code|0|0", header: "GTIN" },
  { col: "W", key: "ps_item_cover_image|0|3", header: "Cover image" },
  { col: "X", key: "ps_item_image_1|0|3", header: "Item Image 1" },
  { col: "Y", key: "ps_item_image_2|0|3", header: "Item Image 2" },
  { col: "Z", key: "ps_item_image_3|0|3", header: "Item Image 3" },
  { col: "AA", key: "ps_item_image_4|0|3", header: "Item Image 4" },
  { col: "AB", key: "ps_item_image_5|0|3", header: "Item Image 5" },
  { col: "AC", key: "ps_item_image_6|0|3", header: "Item Image 6" },
  { col: "AD", key: "ps_item_image_7|0|3", header: "Item Image 7" },
  { col: "AE", key: "ps_item_image_8|0|3", header: "Item Image 8" },
  { col: "AF", key: "ps_weight|1|1", header: "Weight" },
  { col: "AG", key: "ps_length|0|1", header: "Length" },
  { col: "AH", key: "ps_width|0|1", header: "Width" },
  { col: "AI", key: "ps_height|0|1", header: "Height" },
  { col: "AJ", key: "channel_id.2000|0|0", header: "Doorstep Delivery" },
  { col: "AK", key: "channel_id.2001|0|0", header: "Doorstep Delivery (Sea Shipping)" },
  { col: "AL", key: "channel_id.2100|0|0", header: "Bulky Delivery" },
  { col: "AM", key: "channel_id.20087|0|0", header: "Self Collection Locker (SPX Express)" },
  { col: "AN", key: "channel_id.20097|0|0", header: "Self Collection Point (SPX Express)" },
  { col: "AO", key: "ps_product_pre_order_dts|0|1", header: "Pre-order DTS" },
  { col: "AP", key: "et_title_reason|0|0", header: "Fail Reason" },
] as const;

export type MarketplaceProductInput = {
  id: string;
  title: string;
  slug?: string | null;
  description?: string | null;
  price_cents?: number | null;
  currency?: string | null;
  metadata?: Record<string, unknown> | null;
  primary_image?: string | null;
  product_images?: Array<{ url?: string | null; position?: number | null }> | null;
};

export type MarketplaceVariantInput = {
  id?: string | null;
  sku?: string | null;
  gtin?: string | null;
  size?: string | null;
  color?: string | null;
  stock?: number | null;
  price_cents?: number | null;
  weight_g?: number | null;
  length_cm?: number | null;
  width_cm?: number | null;
  height_cm?: number | null;
};

export type MarketplaceRowContext = {
  product: MarketplaceProductInput;
  variant: MarketplaceVariantInput | null;
  sku: string;
  price: string;
  stock: number;
  parcel: ResolvedParcel;
  images: string[];
};

const PUBLIC_ORIGIN = "https://ilwirsports.app";

/**
 * Normalize an image URL into a public HTTPS URL (and request >=1200px width
 * when served through Supabase Storage image transformation endpoints).
 */
export function toPublic1200ImageUrl(rawUrl: string | null | undefined): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "";
  let resolved = trimmed;
  if (trimmed.startsWith("/")) {
    resolved = `${PUBLIC_ORIGIN}${trimmed}`;
  }
  if (!/^https:\/\//i.test(resolved)) return "";
  if (resolved.includes("/storage/v1/render/image/public/")) {
    try {
      const u = new URL(resolved);
      if (!u.searchParams.has("width")) u.searchParams.set("width", "1200");
      if (!u.searchParams.has("height")) u.searchParams.set("height", "1500");
      return u.toString();
    } catch {
      return resolved;
    }
  }
  return resolved;
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

function cleanStr(val: unknown): string {
  return typeof val === "string" || typeof val === "number" ? String(val).trim() : "";
}

/**
 * Build a header/key -> value dictionary for dynamic header-based template filling.
 * Never invents category, HS, or tax codes when absent from metadata.
 */
export function buildMarketplaceKeyedRecord(
  format: MarketplaceFormat,
  ctx: MarketplaceRowContext,
): Record<string, string | number | null | undefined> {
  const { product, variant, sku, price, stock, parcel } = ctx;
  const imgs = ctx.images.map(toPublic1200ImageUrl).filter(Boolean).slice(0, 9);
  const meta = asRecord(product.metadata);
  const mktRoot = asRecord(meta.marketplace);
  const mkt = asRecord(mktRoot[format]);
  const categoryAttributes = asRecord(mkt.category_attributes);
  const shippingChannels = asRecord(mkt.shipping_channels);

  const categoryCode =
    cleanStr(mkt.category_id) ||
    cleanStr(mkt.category_code) ||
    cleanStr(meta[`${format}_category_id`]) ||
    cleanStr(meta.category_code) ||
    cleanStr(meta.category_id);

  const hsCode = cleanStr(mkt.hs_code) || cleanStr(meta.hs_code);
  const taxCode = cleanStr(mkt.tax_code) || cleanStr(meta.tax_code);
  const brand = cleanStr(mkt.brand) || cleanStr(meta.brand) || "ILWIR SPORTS";

  let varName1 = "";
  let varVal1 = "";
  let varName2 = "";
  let varVal2 = "";
  if (variant?.size && variant?.color) {
    varName1 = "Size";
    varVal1 = variant.size;
    varName2 = "Color";
    varVal2 = variant.color;
  } else if (variant?.size) {
    varName1 = "Size";
    varVal1 = variant.size;
  } else if (variant?.color) {
    varName1 = "Color";
    varVal1 = variant.color;
  }

  if (format === "tiktok") {
    const rec: Record<string, string | number | null | undefined> = {
      category: categoryCode,
      Category: categoryCode,
      brand,
      Brand: brand,
      product_name: product.title,
      "Product name": product.title,
      product_description: product.description ?? "",
      "Product description": product.description ?? "",
      main_image: imgs[0] ?? "",
      "Main image": imgs[0] ?? "",
      image_2: imgs[1] ?? "",
      "Image 2": imgs[1] ?? "",
      image_3: imgs[2] ?? "",
      "Image 3": imgs[2] ?? "",
      image_4: imgs[3] ?? "",
      "Image 4": imgs[3] ?? "",
      image_5: imgs[4] ?? "",
      "Image 5": imgs[4] ?? "",
      image_6: imgs[5] ?? "",
      "Image 6": imgs[5] ?? "",
      image_7: imgs[6] ?? "",
      "Image 7": imgs[6] ?? "",
      image_8: imgs[7] ?? "",
      "Product Image 8": imgs[7] ?? "",
      image_9: imgs[8] ?? "",
      "Product Image 9": imgs[8] ?? "",
      property_name_1: varName1,
      "Primary variation name (theme)": varName1,
      property_value_1: varVal1,
      "Primary variation value (option)": varVal1,
      property_1_image: "",
      "Primary variation image 1": "",
      property_name_2: varName2,
      "Secondary variation name (theme)": varName2,
      property_value_2: varVal2,
      "Secondary variation value (option)": varVal2,
      parcel_weight: parcel.weight_g,
      "Package weight(g)": parcel.weight_g,
      parcel_length: parcel.length_cm,
      "Package length(cm)": parcel.length_cm,
      parcel_width: parcel.width_cm,
      "Package width(cm)": parcel.width_cm,
      parcel_height: parcel.height_cm,
      "Package height(cm)": parcel.height_cm,
      delivery: cleanStr(mkt.delivery),
      "Delivery options": cleanStr(mkt.delivery),
      price,
      "Retail Price (Local Currency)": price,
      quantity: stock,
      Quantity: stock,
      seller_sku: sku,
      "Seller SKU": sku,
      size_chart: cleanStr(mkt.size_chart) || cleanStr(meta.size_chart),
      "Size Chart": cleanStr(mkt.size_chart) || cleanStr(meta.size_chart),
      cod: cleanStr(mkt.cod),
      "Choose whether to support cash on delivery.": cleanStr(mkt.cod),
      "Choose whether to support cash on delivery. ": cleanStr(mkt.cod),
      "product_property/100445": cleanStr(meta.gender),
      Gender: cleanStr(meta.gender),
      "product_property/100662": cleanStr(meta.age_group),
      "Age group": cleanStr(meta.age_group),
      "product_property/100701": cleanStr(meta.material),
      Material: cleanStr(meta.material),
      "product_property/101734": cleanStr(mkt.dangerous_goods) || cleanStr(meta.dangerous_goods),
      "Contains dangerous goods?": cleanStr(mkt.dangerous_goods) || cleanStr(meta.dangerous_goods),
      hs_code: hsCode,
      "HS Code": hsCode,
      tax_code: taxCode,
      "Tax Code": taxCode,
    };
    // Category-selected seller templates can require properties beyond the
    // default sports apparel map. Accept only owner-reviewed attributes in
    // actual template property/certification columns. Price/stock/SKU remain
    // authoritative and cannot be overwritten by category metadata.
    for (const column of TIKTOK_V2_COLUMNS) {
      if (!column.key.startsWith("product_property/") &&
          !column.key.startsWith("qualification/")) continue;
      const declared = categoryAttributes[column.key];
      if ((typeof declared === "string" && declared.trim()) ||
          (typeof declared === "number" && Number.isFinite(declared))) {
        rec[column.key] = cleanStr(declared);
      }
    }
    return rec;
  }

  const parentSku = (product.slug ?? product.id).toUpperCase();
  const gtin = cleanStr(variant?.gtin) || cleanStr(meta.gtin);
  return {
    "ps_category|0|0": categoryCode,
    Category: categoryCode,
    "ps_product_name|1|0": product.title,
    "Product Name": product.title,
    "ps_product_description|1|0": product.description ?? "",
    "Product Description": product.description ?? "",
    "ps_minimum_purchase_quantity|0|0": 1,
    "Minimum Purchase Quantity": 1,
    "ps_sku_parent_short|0|0": parentSku,
    "Parent SKU": parentSku,
    "ps_dangerous_goods|0|0": cleanStr(mkt.dangerous_goods) || cleanStr(meta.dangerous_goods),
    "Dangerous Goods": cleanStr(mkt.dangerous_goods) || cleanStr(meta.dangerous_goods),
    "et_title_variation_1|0|0": varName1,
    "Variation Name1": varName1,
    "et_title_option_for_variation_1|0|0": varVal1,
    "Option for Variation 1": varVal1,
    "et_title_variation_2|0|0": varName2,
    "Variation Name2": varName2,
    "et_title_option_for_variation_2|0|0": varVal2,
    "Option for Variation 2": varVal2,
    "ps_price|1|1": price,
    Price: price,
    "ps_stock|0|1": stock,
    Stock: stock,
    "ps_sku_short|0|0": sku,
    SKU: sku,
    "ps_new_size_chart|0|1": cleanStr(mkt.size_chart_template) || cleanStr(meta.size_chart_template),
    "Size Chart Template": cleanStr(mkt.size_chart_template) || cleanStr(meta.size_chart_template),
    "ps_gtin_code|0|0": gtin,
    GTIN: gtin,
    "ps_item_cover_image|0|3": imgs[0] ?? "",
    "Cover image": imgs[0] ?? "",
    "ps_item_image_1|0|3": imgs[1] ?? "",
    "Item Image 1": imgs[1] ?? "",
    "ps_item_image_2|0|3": imgs[2] ?? "",
    "Item Image 2": imgs[2] ?? "",
    "ps_item_image_3|0|3": imgs[3] ?? "",
    "Item Image 3": imgs[3] ?? "",
    "ps_item_image_4|0|3": imgs[4] ?? "",
    "Item Image 4": imgs[4] ?? "",
    "ps_item_image_5|0|3": imgs[5] ?? "",
    "Item Image 5": imgs[5] ?? "",
    "ps_item_image_6|0|3": imgs[6] ?? "",
    "Item Image 6": imgs[6] ?? "",
    "ps_item_image_7|0|3": imgs[7] ?? "",
    "Item Image 7": imgs[7] ?? "",
    "ps_item_image_8|0|3": imgs[8] ?? "",
    "Item Image 8": imgs[8] ?? "",
    "ps_weight|1|1": gramsToKg(parcel.weight_g),
    Weight: gramsToKg(parcel.weight_g),
    "ps_length|0|1": parcel.length_cm,
    Length: parcel.length_cm,
    "ps_width|0|1": parcel.width_cm,
    Width: parcel.width_cm,
    "ps_height|0|1": parcel.height_cm,
    Height: parcel.height_cm,
    "channel_id.2000|0|0": cleanStr(shippingChannels["channel_id.2000"]),
    "Doorstep Delivery": cleanStr(shippingChannels["channel_id.2000"]),
    "channel_id.2001|0|0": cleanStr(shippingChannels["channel_id.2001"]),
    "Doorstep Delivery (Sea Shipping)": cleanStr(shippingChannels["channel_id.2001"]),
    "channel_id.2100|0|0": cleanStr(shippingChannels["channel_id.2100"]),
    "Bulky Delivery": cleanStr(shippingChannels["channel_id.2100"]),
    "channel_id.20087|0|0": cleanStr(shippingChannels["channel_id.20087"]),
    "Self Collection Locker (SPX Express)": cleanStr(shippingChannels["channel_id.20087"]),
    "channel_id.20097|0|0": cleanStr(shippingChannels["channel_id.20097"]),
    "Self Collection Point (SPX Express)": cleanStr(shippingChannels["channel_id.20097"]),
    hs_code: hsCode,
    "HS Code": hsCode,
    tax_code: taxCode,
    "Tax Code": taxCode,
  };
}

/** Map product and variant to TikTok 44-column row (Row 6 start, grams) */
export function mapTikTokRow(ctx: MarketplaceRowContext): Array<string | number | null | undefined> {
  const keyed = buildMarketplaceKeyedRecord("tiktok", ctx);
  return TIKTOK_V2_COLUMNS.map((c) => keyed[c.key] ?? keyed[c.header] ?? "");
}

/** Map product and variant to Shopee 42-column row (Row 7 start, kg) */
export function mapShopeeRow(ctx: MarketplaceRowContext): Array<string | number | null | undefined> {
  const keyed = buildMarketplaceKeyedRecord("shopee", ctx);
  return SHOPEE_V2_COLUMNS.map((c) => keyed[c.key] ?? keyed[c.header] ?? "");
}

/**
 * Generate a complete marketplace workbook by reading sheet names + header rows
 * from the official seller-centre template bytes at export time, or falling back
 * to an exact parity spreadsheet if template bytes are unavailable.
 */
export function buildMarketplaceWorkbook(
  format: MarketplaceFormat,
  dataRows: Array<Array<string | number | null | undefined>>,
  rejected: RejectedEntry[],
  templateBytes?: Uint8Array | null,
  keyedRows?: Array<Record<string, string | number | null | undefined>>,
): Uint8Array {
  if (templateBytes) {
    return fillMarketplaceTemplate(templateBytes, {
      preferredSheetNames: ["Template", "Mass Upload"],
      targetSheetPath: format === "tiktok" ? "xl/worksheets/sheet1.xml" : "xl/worksheets/sheet2.xml",
      startRow: format === "tiktok" ? 6 : 7,
      rows: dataRows,
      keyedRows,
      rejected,
    });
  }

  const cols = format === "tiktok" ? TIKTOK_V2_COLUMNS : SHOPEE_V2_COLUMNS;
  const headerRow1: XlsxCell[] = cols.map((c) => c.key);
  const headerRow2: XlsxCell[] = cols.map(() => "");
  const headerRow3: XlsxCell[] = cols.map((c) => c.header);
  const headerRow4: XlsxCell[] = cols.map(() => "Mandatory/Optional");
  const headerRow5: XlsxCell[] = cols.map(() => "Guidance");
  const headerRow6: XlsxCell[] = cols.map(() => "");

  const templateRows: XlsxCell[][] =
    format === "tiktok"
      ? [headerRow1, headerRow2, headerRow3, headerRow4, headerRow5, ...dataRows]
      : [headerRow1, headerRow2, headerRow3, headerRow4, headerRow5, headerRow6, ...dataRows];

  const mainSheet: XlsxSheet = {
    name: "Template",
    rows: templateRows,
    widths: cols.map((c) => (c.header.length > 20 ? 32 : 18)),
  };

  const rejectedSheet: XlsxSheet = {
    name: "Rejected",
    rows: [
      ["Product", "SKU", "Reason"],
      ...rejected.map((r) => [r.product, r.sku, r.reason]),
    ],
    widths: [36, 24, 52],
  };

  return buildXlsx([mainSheet, rejectedSheet]);
}
