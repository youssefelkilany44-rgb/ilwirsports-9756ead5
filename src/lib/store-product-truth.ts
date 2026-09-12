export const CANONICAL_PILLAR_KEYS = [
  "iman",
  "leadership",
  "workrate",
  "ikhlas",
  "respect",
] as const;

type ProductVariantTruth = {
  size?: string | null;
  color?: string | null;
  stock?: number | null;
};

export type ProductCatalogTruth = {
  title?: string | null;
  slug?: string | null;
  description?: string | null;
  price_cents?: number | null;
  stock?: number | null;
  video_poster_url?: string | null;
  product_images?: Array<{ url?: string | null }> | null;
  product_variants?: ProductVariantTruth[] | null;
  metadata?: Record<string, unknown> | null;
};

export type ProductCatalogTruthResult = {
  ok: boolean;
  errors: string[];
  warnings: string[];
};

export type ProductMutationIntent = "edit" | "publish";

/**
 * Existing-product mutations must never continue after an uncertain pre-read.
 * An upsert with a stale client id can otherwise recreate a deleted product or
 * validate a publish against incomplete state.
 */
export function requireExistingProductRead<T>(result: {
  data: T | null;
  error?: { message?: string } | null;
}): T {
  if (result.error) {
    throw new Error(`Product read failed: ${result.error.message ?? "unknown error"}`);
  }
  if (!result.data) throw new Error("Product not found");
  return result.data;
}

/** Run paid-catalog checks only for a real publish operation or activation. */
export function shouldValidateProductCatalogTruth(input: {
  intent?: ProductMutationIntent;
  existed: boolean;
  wasActive: boolean;
  willBeActive: boolean;
}): boolean {
  return (
    input.intent === "publish" ||
    (!input.existed && input.willBeActive) ||
    (!input.wasActive && input.willBeActive)
  );
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Shared truth contract for every path that can expose a paid product. */
export function validateProductCatalogTruth(
  product: ProductCatalogTruth,
): ProductCatalogTruthResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const title = cleanText(product.title);
  const slug = cleanText(product.slug);
  const description = cleanText(product.description);
  const metadata = product.metadata ?? {};
  const images = product.product_images ?? [];
  const variants = product.product_variants ?? [];

  if (!title) errors.push("Add a public product title.");
  else if (title.length > 150) errors.push("Shorten the title to 150 characters or fewer.");
  else if (title.length < 10)
    warnings.push("A clearer 20-70 character title usually scans better.");

  if (!slug) errors.push("Add a public product URL slug.");
  if (description.length < 40)
    errors.push("Write a product description of at least 40 characters.");
  if (!Number.isInteger(product.price_cents) || Number(product.price_cents) <= 0) {
    errors.push("Set a verified selling price greater than zero.");
  }

  const hasImage = images.some((image) => Boolean(cleanText(image.url)));
  if (!hasImage && !cleanText(product.video_poster_url)) {
    errors.push("Attach at least one stored product image or video poster.");
  }

  const gtin = cleanText(metadata.gtin);
  if (gtin && !/^\d{8,14}$/.test(gtin)) {
    errors.push("GTIN must contain 8-14 digits or be left blank.");
  }

  const category = `${cleanText(metadata.google_product_category)} ${cleanText(metadata.product_type)}`;
  if (/apparel|clothing|sportswear/i.test(category)) {
    if (!cleanText(metadata.gender)) errors.push("Apparel requires a verified gender value.");
    if (!cleanText(metadata.age_group)) errors.push("Apparel requires a verified age group.");
    if (variants.some((variant) => !cleanText(variant.size))) {
      errors.push("Every apparel variant requires a size.");
    }
    if (variants.some((variant) => !cleanText(variant.color))) {
      errors.push("Every apparel variant requires a color.");
    }
  }

  if (!cleanText(metadata.product_type)) {
    warnings.push("Add a detailed product type for stronger channel classification.");
  }
  if (metadata.identifier_exists == null) {
    warnings.push("Confirm whether manufacturer identifiers exist; feeds will not guess.");
  }

  return { ok: errors.length === 0, errors, warnings };
}
