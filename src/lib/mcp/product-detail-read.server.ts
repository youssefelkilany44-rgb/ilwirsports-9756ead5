import type { z } from "zod";
import {
  PRODUCT_DETAIL_CHILD_LIMIT,
  productDetailCurrentAssetSchema,
  productDetailIdSchema,
  productDetailImageSchema,
  productDetailParentSchema,
  productDetailReadiness,
  productDetailSchema,
  productDetailVariantSchema,
  type ProductDetail,
  type ProductDetailErrorCode,
} from "./product-detail-contracts.server";

export const PRODUCT_DETAIL_PARENT_COLUMNS = [
  "id",
  "title",
  "slug",
  "description",
  "price_cents",
  "compare_at_price_cents",
  "currency",
  "status",
  "product_kind",
  "billing_model",
  "inventory_policy",
  "fulfillment_type",
  "delivery_method",
  "payment_policy",
  "requires_package",
  "external_url",
  "preorder",
  "is_active",
  "catalog_visible",
  "archived_at",
  "created_at",
  "updated_at",
  "faq",
  // JSON extraction keeps the original scalar type; ->> would coerce malformed
  // JSON objects/numbers into text. No other metadata is selected or returned.
  "seo_title:metadata->seo_title",
  "seo_description:metadata->seo_description",
].join(",");
export const PRODUCT_DETAIL_VARIANT_COLUMNS =
  "id,product_id,package_id,sku,size,color,price_cents,stock,sort,gtin,mpn";
export const PRODUCT_DETAIL_IMAGE_COLUMNS = "id,product_id,url,alt,position";
export const PRODUCT_DETAIL_ASSET_COLUMNS = "id,product_id,is_current";

interface ProductDetailQuery extends PromiseLike<unknown> {
  eq(column: string, value: string | boolean): ProductDetailQuery;
  order(column: string, options: { ascending: boolean }): ProductDetailQuery;
  limit(value: number): ProductDetailQuery;
}
export interface ProductDetailReadClient {
  from(
    table: "products" | "product_variants" | "product_images" | "product_digital_assets",
  ): unknown;
}

// Keep the generated Supabase type boundary shallow. Only this finite read
// chain is asserted; every resolved receipt remains unknown and is validated.
function table(
  client: ProductDetailReadClient,
  name: Parameters<ProductDetailReadClient["from"]>[0],
) {
  return client.from(name) as {
    select(columns: string, options: { count: "exact" }): ProductDetailQuery;
  };
}

export class ProductDetailReadError extends Error {
  constructor(
    readonly code: Extract<
      ProductDetailErrorCode,
      "read_failed" | "read_incomplete" | "asset_check_failed"
    >,
  ) {
    super(code);
    this.name = "ProductDetailReadError";
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
const own = (value: Record<string, unknown>, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key);
const incomplete = () => new ProductDetailReadError("read_incomplete");

async function rows<T extends { id: string }>(
  read: () => PromiseLike<unknown>,
  schema: z.ZodType<T>,
  maximum: number,
  belongs: (row: T) => boolean,
  failed: "read_failed" | "asset_check_failed" = "read_failed",
): Promise<T[]> {
  let reply: unknown;
  try {
    reply = await read();
  } catch {
    throw new ProductDetailReadError(failed);
  }
  if (!record(reply) || !own(reply, "error")) throw incomplete();
  if (reply.error !== null) {
    if (record(reply.error)) throw new ProductDetailReadError(failed);
    throw incomplete();
  }
  if (
    !own(reply, "data") ||
    !own(reply, "count") ||
    !Array.isArray(reply.data) ||
    typeof reply.count !== "number" ||
    !Number.isSafeInteger(reply.count) ||
    reply.count < 0 ||
    reply.count > maximum ||
    reply.data.length !== reply.count
  )
    throw incomplete();
  const result: T[] = [];
  const ids = new Set<string>();
  for (const raw of reply.data) {
    const parsed = schema.safeParse(raw);
    if (
      !record(raw) ||
      !parsed.success ||
      Object.keys(parsed.data).some((key) => !own(raw, key)) ||
      !belongs(parsed.data) ||
      ids.has(parsed.data.id)
    )
      throw incomplete();
    ids.add(parsed.data.id);
    result.push(parsed.data);
  }
  return result;
}

/**
 * Store staff authorization belongs to the caller. This helper performs only
 * bounded private reads, with a complete exact-count receipt for each cohort.
 * A final matching parent read detects changed/deleted parent evidence; it does
 * not establish a transaction snapshot across independent child queries.
 */
export async function readMerchantProductDetail(
  client: ProductDetailReadClient,
  requestedProductId: string,
): Promise<ProductDetail | null> {
  const identity = productDetailIdSchema.safeParse(requestedProductId);
  if (!identity.success) throw incomplete();
  const productId = identity.data;
  const readParent = () =>
    rows(
      () =>
        table(client, "products")
          .select(PRODUCT_DETAIL_PARENT_COLUMNS, { count: "exact" })
          .eq("id", productId)
          .limit(2),
      productDetailParentSchema,
      1,
      (product) => product.id === productId,
    );
  const first = await readParent();
  if (first.length === 0) return null;
  const parent = first[0];
  const digital = parent.product_kind === "digital_download";
  const [variants, images, assets] = await Promise.all([
    rows(
      () =>
        table(client, "product_variants")
          .select(PRODUCT_DETAIL_VARIANT_COLUMNS, { count: "exact" })
          .eq("product_id", productId)
          .order("sort", { ascending: true })
          .order("id", { ascending: true })
          .limit(PRODUCT_DETAIL_CHILD_LIMIT + 1),
      productDetailVariantSchema,
      PRODUCT_DETAIL_CHILD_LIMIT,
      (row) => row.product_id === productId,
    ),
    rows(
      () =>
        table(client, "product_images")
          .select(PRODUCT_DETAIL_IMAGE_COLUMNS, { count: "exact" })
          .eq("product_id", productId)
          .order("position", { ascending: true })
          .order("id", { ascending: true })
          .limit(PRODUCT_DETAIL_CHILD_LIMIT + 1),
      productDetailImageSchema,
      PRODUCT_DETAIL_CHILD_LIMIT,
      (row) => row.product_id === productId,
    ),
    digital
      ? rows(
          () =>
            table(client, "product_digital_assets")
              .select(PRODUCT_DETAIL_ASSET_COLUMNS, { count: "exact" })
              .eq("product_id", productId)
              .eq("is_current", true)
              .limit(2),
          productDetailCurrentAssetSchema,
          1,
          (row) => row.product_id === productId,
          "asset_check_failed",
        )
      : Promise.resolve([]),
  ]);
  const last = await readParent();
  if (last.length !== 1 || JSON.stringify(parent) !== JSON.stringify(last[0])) throw incomplete();
  const { seo_title, seo_description, ...fields } = parent;
  const compareId = (a: { id: string }, b: { id: string }) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const product = {
    ...fields,
    metadata: { seo_title, seo_description },
    product_variants: variants.sort((a, b) => a.sort - b.sort || compareId(a, b)),
    product_images: images.sort((a, b) => a.position - b.position || compareId(a, b)),
  };
  let readiness: ReturnType<typeof productDetailReadiness>;
  try {
    readiness = productDetailReadiness(product, assets.length === 1);
  } catch {
    throw incomplete();
  }
  const checked = productDetailSchema.safeParse({
    product,
    readiness,
    evidence: {
      consistency: "sequential_reads",
      parent_rechecked: true,
      variants_count: variants.length,
      images_count: images.length,
      current_asset: digital ? (assets.length === 1 ? "present" : "absent") : "not_checked",
      current_asset_count: digital ? assets.length : null,
    },
  });
  if (!checked.success) throw incomplete();
  return checked.data;
}
