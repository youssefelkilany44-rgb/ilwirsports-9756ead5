/**
 * Marketplace template parity engine for TikTok Shop and Shopee mass upload.
 *
 * Requirements (Spec 028 T081-T082):
 *  - TikTok: 44 columns (A..AR), Row 1 machine keys, Row 3 human headers,
 *    data starts at Row 6, Package weight(g) in GRAMS.
 *  - Shopee: 42 columns (A..AP), Row 1 machine keys, Row 3 human headers,
 *    data starts at Row 7, Weight in KG (gramsToKg).
 *  - Public 1200px images (main + up to 8).
 *  - Category/HS/tax codes from product.metadata.
 *  - templateStatus "tiktok.v2" / "shopee.v2".
 *  - Always include "Rejected" worksheet.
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
  images: string[]; // [main, img1, img2, ..., img8]
};

/** Load template binary bytes from filesystem when running under Node.js */
export function loadMarketplaceTemplateBytes(format: MarketplaceFormat): Uint8Array | null {
  try {
    if (typeof process !== "undefined" && process.versions?.node) {
      // Dynamic require / fs to remain safe for non-node bundlers
      const fs = (globalThis as any).require?.("node:fs") ?? null;
      const path = (globalThis as any).require?.("node:path") ?? null;
      if (!fs || !path) return null;

      const filename =
        format === "tiktok"
          ? "tiktok-20261024.xlsx"
          : "shopee-2026-10-29.xlsx";

      const candidates = [
        path.resolve(process.cwd(), "src/assets/marketplaces", filename),
        path.resolve(process.cwd(), "dist/assets/marketplaces", filename),
        path.resolve("C:/Users/joo/Downloads", format === "tiktok" ? "Tiktoksellercenter_batchupload_20261024_template.xlsx" : "Shopee_mass_upload_2026-10-29_basic_template.xlsx"),
      ];

      for (const p of candidates) {
        if (fs.existsSync(p)) {
          const buf = fs.readFileSync(p);
          return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
        }
      }
    }
  } catch {
    // Graceful fallback if filesystem is inaccessible (e.g. browser or edge)
  }
  return null;
}

/** Map product and variant to TikTok 44-column row (Row 6 start, grams) */
export function mapTikTokRow(ctx: MarketplaceRowContext): Array<string | number | null | undefined> {
  const { product, variant, sku, price, stock, parcel, images } = ctx;
  const meta = (product.metadata ?? {}) as Record<string, any>;
  const tiktokMeta = (meta.marketplace?.tiktok ?? {}) as Record<string, any>;

  const category = String(tiktokMeta.category_id ?? meta.tiktok_category_id ?? meta.category_code ?? meta.category_id ?? "Sports & Outdoor");
  const brand = String(meta.brand ?? "ILWIR Sports");

  const row = new Array<string | number | null | undefined>(TIKTOK_V2_COLUMNS.length).fill("");
  row[0] = category; // A: category
  row[1] = brand; // B: brand
  row[2] = product.title; // C: product_name
  row[3] = product.description ?? ""; // D: product_description
  row[4] = images[0] ?? ""; // E: main_image
  row[5] = images[1] ?? ""; // F: image_2
  row[6] = images[2] ?? ""; // G: image_3
  row[7] = images[3] ?? ""; // H: image_4
  row[8] = images[4] ?? ""; // I: image_5
  row[9] = images[5] ?? ""; // J: image_6
  row[10] = images[6] ?? ""; // K: image_7
  row[11] = images[7] ?? ""; // L: image_8
  row[12] = images[8] ?? ""; // M: image_9

  // Variations
  if (variant?.size && variant?.color) {
    row[13] = "Size"; // N: property_name_1
    row[14] = variant.size; // O: property_value_1
    row[15] = ""; // P: property_1_image
    row[16] = "Color"; // Q: property_name_2
    row[17] = variant.color; // R: property_value_2
  } else if (variant?.size) {
    row[13] = "Size";
    row[14] = variant.size;
  } else if (variant?.color) {
    row[13] = "Color";
    row[14] = variant.color;
  }

  // Weight in GRAMS for TikTok!
  row[18] = parcel.weight_g; // S: parcel_weight (g)
  row[19] = parcel.length_cm; // T: parcel_length (cm)
  row[20] = parcel.width_cm; // U: parcel_width (cm)
  row[21] = parcel.height_cm; // V: parcel_height (cm)

  row[22] = ""; // W: delivery
  row[23] = price; // X: price (MYR)
  row[24] = stock; // Y: quantity
  row[25] = sku; // Z: seller_sku
  row[26] = String(tiktokMeta.size_chart ?? meta.size_chart ?? ""); // AA: size_chart
  row[27] = String(tiktokMeta.cod ?? "No"); // AB: cod

  return row;
}

/** Map product and variant to Shopee 42-column row (Row 7 start, kg) */
export function mapShopeeRow(ctx: MarketplaceRowContext): Array<string | number | null | undefined> {
  const { product, variant, sku, price, stock, parcel, images } = ctx;
  const meta = (product.metadata ?? {}) as Record<string, any>;
  const shopeeMeta = (meta.marketplace?.shopee ?? {}) as Record<string, any>;

  const category = String(shopeeMeta.category_id ?? meta.shopee_category_id ?? meta.category_code ?? meta.category_id ?? "100001");
  const parentSku = (product.slug ?? product.id).toUpperCase();

  const row = new Array<string | number | null | undefined>(SHOPEE_V2_COLUMNS.length).fill("");
  row[0] = category; // A: ps_category|0|0
  row[1] = product.title; // B: ps_product_name|1|0
  row[2] = product.description ?? ""; // C: ps_product_description|1|0
  row[3] = ""; // D: ps_maximum_purchase_quantity
  row[4] = ""; // E: ps_maximum_purchase_quantity_start_date
  row[5] = ""; // F: ps_maximum_purchase_quantity_time_period
  row[6] = ""; // G: ps_maximum_purchase_quantity_end_date
  row[7] = 1; // H: ps_minimum_purchase_quantity
  row[8] = parentSku; // I: ps_sku_parent_short
  row[9] = String(shopeeMeta.dangerous_goods ?? meta.dangerous_goods ?? "No"); // J: ps_dangerous_goods
  row[10] = ""; // K: et_title_variation_integration_no

  // Variations
  if (variant?.size && variant?.color) {
    row[11] = "Size"; // L: et_title_variation_1
    row[12] = variant.size; // M: et_title_option_for_variation_1
    row[13] = ""; // N: et_title_image_per_variation
    row[14] = "Color"; // O: et_title_variation_2
    row[15] = variant.color; // P: et_title_option_for_variation_2
  } else if (variant?.size) {
    row[11] = "Size";
    row[12] = variant.size;
  } else if (variant?.color) {
    row[11] = "Color";
    row[12] = variant.color;
  }

  row[16] = price; // Q: ps_price|1|1
  row[17] = stock; // R: ps_stock|0|1
  row[18] = sku; // S: ps_sku_short
  row[19] = String(shopeeMeta.size_chart_template ?? meta.size_chart_template ?? ""); // T: ps_new_size_chart
  row[20] = ""; // U: et_title_size_chart
  row[21] = String(variant?.id ? (meta.gtin ?? "") : ""); // V: ps_gtin_code

  // Images (cover + 8 item images)
  row[22] = images[0] ?? ""; // W: ps_item_cover_image
  row[23] = images[1] ?? ""; // X: ps_item_image_1
  row[24] = images[2] ?? ""; // Y: ps_item_image_2
  row[25] = images[3] ?? ""; // Z: ps_item_image_3
  row[26] = images[4] ?? ""; // AA: ps_item_image_4
  row[27] = images[5] ?? ""; // AB: ps_item_image_5
  row[28] = images[6] ?? ""; // AC: ps_item_image_6
  row[29] = images[7] ?? ""; // AD: ps_item_image_7
  row[30] = images[8] ?? ""; // AE: ps_item_image_8

  // Weight in KG via gramsToKg for Shopee!
  row[31] = gramsToKg(parcel.weight_g); // AF: ps_weight|1|1 (kg)
  row[32] = parcel.length_cm; // AG: ps_length|0|1 (cm)
  row[33] = parcel.width_cm; // AH: ps_width|0|1 (cm)
  row[34] = parcel.height_cm; // AI: ps_height|0|1 (cm)

  // Channels
  row[35] = "On"; // AJ: Doorstep Delivery
  row[36] = "Off"; // AK: Doorstep Delivery (Sea Shipping)
  row[37] = "Off"; // AL: Bulky Delivery
  row[38] = "On"; // AM: Self Collection Locker (SPX Express)
  row[39] = "On"; // AN: Self Collection Point (SPX Express)
  row[40] = ""; // AO: ps_product_pre_order_dts
  row[41] = ""; // AP: et_title_reason

  return row;
}

/**
 * Generate a complete marketplace workbook by either filling the official template
 * or generating an exact parity spreadsheet if template bytes are not loaded.
 */
export function buildMarketplaceWorkbook(
  format: MarketplaceFormat,
  dataRows: Array<Array<string | number | null | undefined>>,
  rejected: RejectedEntry[],
  templateBytes?: Uint8Array | null,
): Uint8Array {
  const bytes = templateBytes ?? loadMarketplaceTemplateBytes(format);

  if (bytes) {
    if (format === "tiktok") {
      return fillMarketplaceTemplate(bytes, {
        targetSheetPath: "xl/worksheets/sheet1.xml",
        startRow: 6,
        rows: dataRows,
        rejected,
      });
    } else {
      return fillMarketplaceTemplate(bytes, {
        targetSheetPath: "xl/worksheets/sheet2.xml",
        startRow: 7,
        rows: dataRows,
        rejected,
      });
    }
  }

  // Exact parity fallback generator using xlsx-lite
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
