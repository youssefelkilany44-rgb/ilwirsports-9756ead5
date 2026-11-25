import { INVENTORY_POLICIES } from "@/lib/product-capabilities";

export const CANONICAL_PILLAR_KEYS = [
  "iman",
  "leadership",
  "workrate",
  "ikhlas",
  "respect",
] as const;

export type ProductImageTruth = {
  url?: string | null;
  alt?: string | null;
};

export type ProductVariantTruth = {
  size?: string | null;
  color?: string | null;
  stock?: number | null;
  price_cents?: number | null;
};

export type ProductDigitalAssetTruth = {
  storage_path?: string | null;
  is_current?: boolean | null;
};

export type ProductCatalogTruth = {
  title?: string | null;
  slug?: string | null;
  description?: string | null;
  price_cents?: number | null;
  stock?: number | null;
  video_url?: string | null;
  video_poster_url?: string | null;
  // Spec 015 FR-A03 — capability-aware publish readiness reads these.
  product_kind?: string | null;
  billing_model?: string | null;
  inventory_policy?: string | null;
  external_url?: string | null;
  product_images?: ProductImageTruth[] | null;
  product_variants?: ProductVariantTruth[] | null;
  product_digital_assets?: ProductDigitalAssetTruth[] | null;
  metadata?: Record<string, unknown> | null;
};

export type ProductCatalogTruthResult = {
  ok: boolean;
  errors: string[];
  warnings: string[];
};

export type ProductMutationIntent = "edit" | "publish" | "stage_publish";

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
    input.intent === "stage_publish" ||
    (!input.existed && input.willBeActive) ||
    (!input.wasActive && input.willBeActive)
  );
}

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * 021 T040 — the one price rule, shared by validateProductCatalogTruth and the capability check on patches. A free line
 * may be priced at zero; every other line needs a whole-cent price above zero.
 */
export function priceMatchesBilling(
  billingModel: string | null | undefined,
  priceCents: number | null | undefined,
): boolean {
  const price = Number(priceCents);
  return Number.isInteger(priceCents) && (billingModel === "free" ? price >= 0 : price > 0);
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
  // Spec 015 FR-A03: a free line (`billing_model='free'`) is legitimately
  // priced at zero. The strict > 0 rule still holds for every paid product.
  // External links have payment_policy=none and do not sell through this cart.
  // Preserve their URL-based readiness without inventing a local selling price.
  const priceOk =
    product.product_kind === "external_link"
      ? Number.isInteger(product.price_cents) && Number(product.price_cents) >= 0
      : priceMatchesBilling(product.billing_model, product.price_cents);
  if (!priceOk) {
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

// ─── Spec 015 FR-A03 — capability-aware publish readiness ────────────────────

/**
 * Stable, machine-readable publish refusal codes. Callers (admin checklist,
 * MCP, chat) render the reason, never raw DB text. The set is closed so a UI
 * can map every code to i18n.
 */
export type PublishReadinessReason =
  | "missing_title"
  | "missing_slug"
  | "missing_description"
  | "missing_image"
  | "missing_alt"
  | "bad_image_format"
  | "no_variants"
  | "missing_price"
  | "missing_stock_policy"
  | "missing_asset"
  | "bad_external_url"
  | "not_https"
  | "free_price_not_zero";

export type PublishReadiness = {
  ok: boolean;
  reasons: PublishReadinessReason[];
};

/**
 * Spec 015 T044 / FR-B05 — catalog-deliverable image formats. Judged from the
 * URL extension only: extensionless CDN/transform URLs are not judged (a row
 * that cannot prove the rule is not failed for it).
 */
const CATALOG_IMAGE_EXTS = new Set(["webp", "avif", "jpg", "jpeg", "png", "gif"]);

export function catalogImageExt(url: string): string | null {
  const path = url.split(/[?#]/)[0] ?? "";
  const base = path.split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return null;
  return base.slice(dot + 1).toLowerCase();
}

function isHttpsUrl(value: string): boolean {
  if (!/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * FR-A03 publish truth, derived from the product's capabilities:
 *  - physical          → ≥1 variant with a price and a stock policy
 *  - digital_download  → a current asset attached unless it delivers license codes
 *  - external_link     → a valid https URL
 *  - free (any kind)   → price 0 AND billing_model='free'
 *  - every kind        → title, slug, ≥1 image with alt text, description
 *
 * Returns every failing code so the caller can show a checklist rather than
 * the first error. `validateProductCatalogTruth` (the legacy paid gate) is
 * unchanged and still runs alongside this in the write path.
 */
export function evaluatePublishReadiness(product: ProductCatalogTruth): PublishReadiness {
  const reasons: PublishReadinessReason[] = [];
  const title = cleanText(product.title);
  const slug = cleanText(product.slug);
  const description = cleanText(product.description);
  const kind = cleanText(product.product_kind);
  const isFree = cleanText(product.billing_model) === "free";
  const images = product.product_images ?? [];
  const variants = product.product_variants ?? [];

  // Universal (every kind).
  if (!title) reasons.push("missing_title");
  if (!slug) reasons.push("missing_slug");
  if (!description) reasons.push("missing_description");
  if (!images.some((image) => cleanText(image.url))) reasons.push("missing_image");
  if (images.some((image) => cleanText(image.url) && !cleanText(image.alt))) {
    reasons.push("missing_alt");
  }
  if (
    images.some((image) => {
      const url = cleanText(image.url);
      if (!url) return false;
      const ext = catalogImageExt(url);
      return ext !== null && !CATALOG_IMAGE_EXTS.has(ext);
    })
  ) {
    reasons.push("bad_image_format");
  }

  // Free is a price policy, not a kind: it composes with any kind.
  if (isFree && Number(product.price_cents) !== 0) reasons.push("free_price_not_zero");

  if (kind === "physical") {
    if (variants.length === 0) {
      reasons.push("no_variants");
    } else {
      const hasPrice =
        variants.some((variant) =>
          typeof variant.price_cents === "number"
            ? isFree
              ? variant.price_cents >= 0
              : variant.price_cents > 0
            : false,
        ) || (isFree ? Number(product.price_cents) >= 0 : Number(product.price_cents) > 0);
      if (!hasPrice) reasons.push("missing_price");
      const hasStockPolicy =
        variants.some((variant) => typeof variant.stock === "number") ||
        (product.inventory_policy != null &&
          (INVENTORY_POLICIES as readonly string[]).includes(product.inventory_policy));
      if (!hasStockPolicy) reasons.push("missing_stock_policy");
    }
  } else if (kind === "digital_download") {
    const assets = product.product_digital_assets ?? [];
    const hasCurrentAsset = assets.some(
      (asset) => (asset.is_current ?? true) && cleanText(asset.storage_path),
    );
    if (!hasCurrentAsset && cleanText(product.metadata?.digital_type) !== "license_code") {
      reasons.push("missing_asset");
    }
    if (!isFree && !(Number(product.price_cents) > 0)) reasons.push("missing_price");
  } else if (kind === "external_link") {
    const url = cleanText(product.external_url);
    if (!url) reasons.push("bad_external_url");
    else if (!/^https:\/\//i.test(url)) reasons.push("not_https");
    else if (!isHttpsUrl(url)) reasons.push("bad_external_url");
  } else {
    // power_up (entitlement) and any other known kind: a paid line needs a price.
    if (!isFree && !(Number(product.price_cents) > 0)) reasons.push("missing_price");
  }

  return { ok: reasons.length === 0, reasons };
}
