import { z } from "zod";
import {
  billingModelSchema,
  deliveryMethodSchema,
  fulfillmentTypeSchema,
  inventoryPolicySchema,
  paymentPolicySchema,
  productKindSchema,
  productSchema,
} from "@/lib/store-product-schema";
import { productReadinessSignals } from "./tools/_product-readiness";
import { isOrderReadTimestamp } from "@/lib/store/order-read-timestamp";

export const PRODUCT_DETAIL_CHILD_LIMIT = 1000;
export const PRODUCT_DETAIL_OUTPUT_BYTES = 262144;

// z.string().uuid() alone must not accept a UUID followed by a final newline.
export const productDetailIdSchema = z
  .string()
  .length(36)
  .uuid()
  .transform((value) => value.toLowerCase());
export const productDetailInputSchema = z.object({ product_id: productDetailIdSchema }).strict();
const integer = z.number().int().safe();
const timestamp = z
  .string()
  .max(40)
  .datetime({ offset: true })
  .refine(
    (value) => value.trim() === value && isOrderReadTimestamp(value),
    "Invalid exact timestamp",
  );
const nullableLabel = z.string().max(256).nullable();
const seoTitle = z.string().max(500).nullable();
const seoDescription = z.string().max(2000).nullable();

const productFields = {
  id: productDetailIdSchema,
  // A read must still describe an incomplete draft. These bounds do not apply
  // the create/publish minimum-title, price, currency or eligibility policies.
  title: z.string().max(500).nullable(),
  slug: z.string().max(180).nullable(),
  description: z.string().max(20000).nullable(),
  price_cents: integer.nullable(),
  compare_at_price_cents: integer.nullable(),
  currency: z.string().max(32).nullable(),
  status: z.enum(["draft", "scheduled", "published", "archived"]),
  product_kind: productKindSchema.nullable(),
  billing_model: billingModelSchema.nullable(),
  inventory_policy: inventoryPolicySchema.nullable(),
  fulfillment_type: fulfillmentTypeSchema.nullable(),
  delivery_method: deliveryMethodSchema.nullable(),
  payment_policy: paymentPolicySchema.nullable(),
  requires_package: z.boolean(),
  external_url: z.string().max(2048).nullable(),
  preorder: z.boolean(),
  is_active: z.boolean(),
  catalog_visible: z.boolean(),
  archived_at: timestamp.nullable(),
  created_at: timestamp,
  updated_at: timestamp,
  // Keep the existing authored FAQ shape and bounds; do not expose arbitrary
  // JSON keys or the separate, private product_seo_drafts content.
  faq: productSchema.shape.faq.unwrap(),
};

/** Exact database projection, including only two selected metadata leaves. */
export const productDetailParentSchema = z
  .object({
    ...productFields,
    seo_title: seoTitle,
    seo_description: seoDescription,
  })
  .strict();

export const productDetailVariantSchema = z
  .object({
    id: productDetailIdSchema,
    product_id: productDetailIdSchema,
    package_id: productDetailIdSchema.nullable(),
    sku: nullableLabel,
    size: nullableLabel,
    color: nullableLabel,
    price_cents: integer.nullable(),
    // Signed raw stock is an observation, not sellable quantity. Reservations
    // and quote/publication authority remain outside this read contract.
    stock: integer,
    sort: integer,
    gtin: z.string().max(64).nullable(),
    mpn: nullableLabel,
  })
  .strict();

export const productDetailImageSchema = z
  .object({
    id: productDetailIdSchema,
    product_id: productDetailIdSchema,
    url: z.string().max(2048),
    alt: z.string().max(1000).nullable(),
    position: integer,
  })
  .strict();

export const productDetailCurrentAssetSchema = z
  .object({
    id: productDetailIdSchema,
    product_id: productDetailIdSchema,
    is_current: z.literal(true),
  })
  .strict();

export const productDetailProductSchema = z
  .object({
    ...productFields,
    metadata: z.object({ seo_title: seoTitle, seo_description: seoDescription }).strict(),
    product_variants: z.array(productDetailVariantSchema).max(PRODUCT_DETAIL_CHILD_LIMIT),
    product_images: z.array(productDetailImageSchema).max(PRODUCT_DETAIL_CHILD_LIMIT),
  })
  .strict();

const readinessSchema = z
  .object({
    has_title: z.boolean(),
    has_slug: z.boolean(),
    has_image: z.boolean(),
    has_price: z.boolean(),
    stock_total: integer,
    in_stock: z.boolean(),
    has_digital_asset: z.boolean(),
    availability_note: z
      .enum(["No current private PDF/file attached; download unavailable", "Out of stock"])
      .nullable(),
    seo_title: z.boolean(),
    seo_description: z.boolean(),
    faq_authored: z.boolean(),
    jsonld_eligible: z.boolean(),
  })
  .strict();

type Product = z.infer<typeof productDetailProductSchema>;
export function productDetailReadiness(product: Product, hasCurrentDigitalAsset: boolean) {
  let stock = 0;
  for (const variant of product.product_variants) {
    stock += variant.stock;
    if (!Number.isSafeInteger(stock)) throw new Error("product_detail_stock_total_unavailable");
  }
  const signals = productReadinessSignals(product, stock, hasCurrentDigitalAsset);
  return {
    has_title: Boolean(product.title),
    has_slug: Boolean(product.slug),
    has_image: product.product_images.length > 0,
    has_price: signals.validPrice,
    stock_total: stock,
    in_stock: signals.available,
    has_digital_asset: hasCurrentDigitalAsset,
    availability_note: signals.availabilityNote ?? null,
    seo_title: Boolean(product.metadata.seo_title),
    seo_description: Boolean(product.metadata.seo_description),
    faq_authored: product.faq !== null && product.faq.length > 0,
    jsonld_eligible: Boolean(product.title) && Boolean(product.slug) && signals.validPrice,
  };
}

export const productDetailSchema = z
  .object({
    product: productDetailProductSchema,
    readiness: readinessSchema,
    evidence: z
      .object({
        consistency: z
          .literal("sequential_reads")
          .describe("Independent parent and child queries; not a transaction snapshot."),
        parent_rechecked: z
          .literal(true)
          .describe("The validated parent projection matched before and after the child queries."),
        variants_count: integer.nonnegative().max(PRODUCT_DETAIL_CHILD_LIMIT),
        images_count: integer.nonnegative().max(PRODUCT_DETAIL_CHILD_LIMIT),
        current_asset: z.enum(["present", "absent", "not_checked"]),
        current_asset_count: z.number().int().min(0).max(1).nullable(),
      })
      .strict(),
  })
  .strict()
  .superRefine((value, ctx) => {
    const invalid = (path: Array<string | number>, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
    const productId = value.product.id;
    for (const [key, rows] of [
      ["product_variants", value.product.product_variants],
      ["product_images", value.product.product_images],
    ] as const) {
      const ids = new Set<string>();
      for (const row of rows) {
        if (row.product_id !== productId || ids.has(row.id))
          invalid(["product", key], "Invalid child membership");
        ids.add(row.id);
      }
    }
    if (value.evidence.variants_count !== value.product.product_variants.length)
      invalid(["evidence", "variants_count"], "Variant count mismatch");
    if (value.evidence.images_count !== value.product.product_images.length)
      invalid(["evidence", "images_count"], "Image count mismatch");
    const digital = value.product.product_kind === "digital_download";
    const present = value.evidence.current_asset === "present";
    if (digital) {
      if (
        value.evidence.current_asset === "not_checked" ||
        value.evidence.current_asset_count !== (present ? 1 : 0)
      ) {
        invalid(["evidence", "current_asset"], "Current-asset evidence is incomplete");
      }
    } else if (
      value.evidence.current_asset !== "not_checked" ||
      value.evidence.current_asset_count !== null
    ) {
      invalid(
        ["evidence", "current_asset"],
        "No current-asset lookup belongs to this product read",
      );
    }
    try {
      const expected = productDetailReadiness(value.product, present);
      for (const key of Object.keys(expected) as Array<keyof typeof expected>) {
        if (value.readiness[key] !== expected[key])
          invalid(["readiness", key], "Readiness does not match observed evidence");
      }
    } catch {
      invalid(["readiness", "stock_total"], "Stock total is not representable");
    }
    if (new TextEncoder().encode(JSON.stringify(value)).byteLength > PRODUCT_DETAIL_OUTPUT_BYTES) {
      invalid([], "Product detail exceeds the response bound");
    }
  });

export type ProductDetail = z.infer<typeof productDetailSchema>;
export const productDetailErrorCodeSchema = z.enum([
  "unauthenticated",
  "forbidden",
  "role_check_failed",
  "invalid_input",
  "not_found",
  "read_failed",
  "read_incomplete",
  "asset_check_failed",
]);
export type ProductDetailErrorCode = z.infer<typeof productDetailErrorCodeSchema>;
const messages: Record<ProductDetailErrorCode, string> = {
  unauthenticated: "Sign in to read merchant product details.",
  forbidden: "Product details require an authorized store staff role.",
  role_check_failed: "Could not verify the store staff role.",
  invalid_input: "Provide one valid product UUID.",
  not_found: "Product not found.",
  read_failed: "Could not read the product details.",
  read_incomplete: "Complete product details could not be verified within the read bounds.",
  asset_check_failed: "Could not verify the current digital asset.",
};
/** The shared wrapper may add its own bounded, sanitized hint and message. */
export const productDetailErrorSchema = z
  .object({
    code: productDetailErrorCodeSchema,
    message: z.string().min(1).max(200),
    hint: z.string().min(1).max(250).optional(),
  })
  .strict();

export function productDetailFailure(code: unknown) {
  const checked = productDetailErrorCodeSchema.safeParse(code);
  const safeCode = checked.success ? checked.data : "read_failed";
  const error = { code: safeCode, message: messages[safeCode] };
  return {
    content: [{ type: "text" as const, text: `[${safeCode}] ${error.message}` }],
    structuredContent: { error },
    isError: true as const,
  };
}

export function productDetailResult(value: unknown, requestedProductId: string) {
  const checked = productDetailSchema.safeParse(value);
  const requested = productDetailIdSchema.safeParse(requestedProductId);
  if (!checked.success || !requested.success || checked.data.product.id !== requested.data)
    return productDetailFailure("read_incomplete");
  return {
    content: [{ type: "text" as const, text: JSON.stringify(checked.data) }],
    structuredContent: { detail: checked.data },
  };
}
