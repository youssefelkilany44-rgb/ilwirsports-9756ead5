/**
 * One-link import → ILWIR draft, normalized.
 *
 * This is the single code path every product-add from a URL must flow
 * through — the admin Import tab and any later connector call
 * ("Add this product: <URL>") share `normalizeImportedProduct` plus
 * `buildImportDraftRow`. A second implementation is a second opinion about
 * catalog truth, and that is how invented stock ships.
 *
 * Non-negotiable rules (spec one-link-product-importer + repo AGENTS.md):
 *  - Never invent catalog truth. Anything the scrape cannot prove (stock,
 *    retail price, identifiers, shipping, brand claims) stays null/unknown
 *    and lands on the publish-blocker list, never in the row.
 *  - The supplier's price is a COST fact. The ILWIR retail price is a separate
 *    owner decision, so the draft row always carries price_cents = 0 until a
 *    human sets it — the publish gate (`validateProductCatalogTruth`) then
 *    refuses the draft with a named reason instead of selling at cost.
 *  - Competitor trademarks and creative never enter the listing. A supplier
 *    brand claim is stripped from title/description and kept ONLY in
 *    metadata provenance, flagged for review, so publish review sees it.
 *  - Currency is constrained to the store allow-list at this boundary. An
 *    unrecognized code falls back to MYR and is flagged, never stored raw
 *    (the "MRM 79.00" PDP incident).
 *  - Never throws on bad input. A hostile or empty payload yields blockers,
 *    not an exception and not a half-written product.
 */
import { slugify } from "@/lib/slug";
import { cleanImportedProductTitle } from "@/lib/store-product-copy";
import { ALLOWED_STORE_CURRENCIES, type AllowedStoreCurrency } from "@/lib/store-product-schema";

export type ImportProvider = "aliexpress" | "shopee" | "amazon" | "tiktok" | "generic";

/** Source detection from the URL alone. Never throws — garbage in, "generic" out. */
export function detectImportProvider(urlStr: string): ImportProvider {
  try {
    const host = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, "");
    if (host.includes("aliexpress.")) return "aliexpress";
    if (host === "shopee.com.my" || host.endsWith(".shopee.com.my")) return "shopee";
    if (host.includes("amazon.")) return "amazon";
    if (host.includes("tiktok.")) return "tiktok";
    return "generic";
  } catch {
    return "generic";
  }
}

/** A source variation mapped onto the ILWIR product_variants model. */
export type NormalizedVariant = {
  size: string | null;
  color: string | null;
  sku: string | null;
  /** Supplier cost for this variation, in cents. Never the ILWIR retail price. */
  supplierPriceCents: number | null;
  /** Source-claimed stock. Kept as a CLAIM only — never trusted for publish. */
  stockClaim: number | null;
  gtin: string | null;
  mpn: string | null;
  /** Option dimensions ILWIR does not model, preserved instead of discarded. */
  rawOptions: Record<string, string>;
  sourceVariantId: string | null;
};

/** The raw scrape result, as produced by `extractProductImportPreview`. */
export type RawImportPayload = {
  url: string;
  title: string | null;
  description: string | null;
  images: string[];
  price_cents: number | null;
  currency: string | null;
  brand: string | null;
  product_type: string | null;
  gtin: string | null;
  mpn: string | null;
  /** Canonical extraction extras. Optional so older callers keep working. */
  variants?: Array<{
    size: string | null;
    color: string | null;
    sku: string | null;
    price_cents: number | null;
    stock: number | null;
    gtin: string | null;
    mpn: string | null;
    raw_options?: Record<string, string>;
    source_variant_id?: string | null;
  }>;
  source_product_id?: string | null;
  stock_signal?: "in_stock" | "out_of_stock" | null;
  shipping_facts?: Record<string, string | number> | null;
  confidence?: number | null;
  extractor?: string | null;
  warnings?: string[];
};


export type NormalizedImport = {
  /** Listing title with supplier brand claims removed. Never empty. */
  title: string;
  titleNeedsReview: boolean;
  /** Factual description or null. Null means "unknown", never invented copy. */
  description: string | null;
  /** Supplier cost in cents, or null when the scrape could not prove one. */
  supplierPriceCents: number | null;
  currency: AllowedStoreCurrency;
  currencyNeedsReview: boolean;
  /** Remote image URLs, staged only — rights are ALWAYS unverified at import. */
  images: string[];
  /** Supplier brand claim, kept OUT of the listing, visible only in provenance. */
  brandClaim: string | null;
  brandClaimRemoved: boolean;
  /** Kept only when format-valid, and always flagged for human confirmation. */
  gtin: string | null;
  mpn: string | null;
  identifiersNeedReview: boolean;
  productType: string | null;
  /** Source variations, preserved instead of flattened into one product. */
  variants: NormalizedVariant[];
  sourceProductId: string | null;
  stockSignal: "in_stock" | "out_of_stock" | null;
  shippingFacts: Record<string, string | number> | null;
  extractionConfidence: number | null;
  extractor: string | null;
  extractionWarnings: string[];
  sourceUrl: string;

  provider: ImportProvider;
  fetchedAt: string;
  /** Per-field review flags, so the UI knows exactly what to highlight. */
  fieldReview: Record<string, boolean>;
  /** Why this draft cannot publish yet. Empty is impossible at import. */
  publishBlockers: string[];
  needsReview: true;
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Strip a supplier brand claim from listing copy.
 *
 * The brand name is a competitor trademark until the owner proves otherwise,
 * so it may not appear in the title or description a customer could read.
 * Returns the cleaned text plus whether anything was removed.
 */
export function stripBrandClaim(
  text: string,
  brand: string | null,
): { text: string; removed: boolean } {
  const claim = (brand ?? "").trim();
  if (!claim || claim.length < 2) return { text, removed: false };
  const re = new RegExp(`\\b${escapeRegExp(claim)}\\b`, "gi");
  const stripped = text
    .replace(re, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:)\]-])/g, "$1")
    .trim();
  return { text: stripped, removed: stripped !== text };
}

function toDisplayTitle(raw: string | null, provider: ImportProvider, now: Date): string {
  const cleaned = raw ? cleanImportedProductTitle(raw).slice(0, 160).trim() : "";
  if (cleaned) return cleaned;
  const day = now.toISOString().slice(0, 10);
  return `Untitled import — ${provider} (${day})`;
}

export function normalizeImportedProduct(
  raw: RawImportPayload,
  now: Date = new Date(),
): NormalizedImport {
  const provider = detectImportProvider(raw.url);
  const fetchedAt = now.toISOString();

  const { text: titleNoBrand, removed: brandRemovedFromTitle } = stripBrandClaim(
    toDisplayTitle(raw.title, provider, now),
    raw.brand,
  );
  const titleNeedsReview = !raw.title || brandRemovedFromTitle;

  let description: string | null =
    typeof raw.description === "string" && raw.description.trim()
      ? raw.description.trim().slice(0, 5000)
      : null;
  let brandRemovedFromDesc = false;
  if (description) {
    const stripped = stripBrandClaim(description, raw.brand);
    description = stripped.text;
    brandRemovedFromDesc = stripped.removed;
  }

  const currencyUpper = (raw.currency ?? "").trim().toUpperCase();
  const currencyAllowed = (ALLOWED_STORE_CURRENCIES as readonly string[]).includes(currencyUpper);
  const currency: AllowedStoreCurrency = currencyAllowed
    ? (currencyUpper as AllowedStoreCurrency)
    : "MYR";

  const supplierPriceCents =
    typeof raw.price_cents === "number" && Number.isInteger(raw.price_cents) && raw.price_cents > 0
      ? raw.price_cents
      : null;

  const gtin =
    typeof raw.gtin === "string" && /^\d{8,14}$/.test(raw.gtin.trim()) ? raw.gtin.trim() : null;
  const mpn = typeof raw.mpn === "string" && raw.mpn.trim() ? raw.mpn.trim().slice(0, 120) : null;
  const identifiersNeedReview = Boolean(raw.gtin || raw.mpn);

  const brandClaim =
    typeof raw.brand === "string" && raw.brand.trim() ? raw.brand.trim().slice(0, 120) : null;

  const images = Array.isArray(raw.images)
    ? Array.from(
        new Set(
          raw.images.filter((u): u is string => typeof u === "string" && /^https?:\/\//.test(u)),
        ),
      ).slice(0, 8)
    : [];

  const publishBlockers: string[] = [];
  if (supplierPriceCents == null) {
    publishBlockers.push(
      "No supplier price could be read — confirm the cost, then set the ILWIR retail price.",
    );
  } else {
    publishBlockers.push(
      "Set the ILWIR retail price — the imported figure is the supplier's cost, not our selling price.",
    );
  }
  if (images.length === 0) {
    publishBlockers.push("Attach at least one stored product image with cleared rights.");
  } else {
    publishBlockers.push(
      "Confirm image rights for every staged photo — imported images are never cleared at import.",
    );
  }
  publishBlockers.push(
    "Add at least one variant with verified stock — imports never invent stock.",
  );
  if (!description || description.length < 40) {
    publishBlockers.push("Write a product description of at least 40 characters.");
  }
  if (brandClaim) {
    publishBlockers.push(
      "Review the supplier brand claim in provenance — competitor trademarks never publish.",
    );
  }
  if (!currencyAllowed && raw.currency) {
    publishBlockers.push(
      `Confirm the currency — “${raw.currency.trim().slice(0, 12)}” is not a store currency, defaulted to MYR.`,
    );
  }

  // Variations are mapped, never flattened; anything ILWIR does not model is
  // kept as raw option facts so review can see what the source actually said.
  const variants: NormalizedVariant[] = (Array.isArray(raw.variants) ? raw.variants : [])
    .slice(0, 60)
    .map((v) => ({
      size: v.size ?? null,
      color: v.color ?? null,
      sku: typeof v.sku === "string" && v.sku.trim() ? v.sku.trim().slice(0, 80) : null,
      supplierPriceCents:
        typeof v.price_cents === "number" && Number.isFinite(v.price_cents) && v.price_cents > 0
          ? Math.round(v.price_cents)
          : null,
      stockClaim:
        typeof v.stock === "number" && Number.isFinite(v.stock) && v.stock >= 0
          ? Math.round(v.stock)
          : null,
      gtin: typeof v.gtin === "string" && /^\d{8,14}$/.test(v.gtin.trim()) ? v.gtin.trim() : null,
      mpn: typeof v.mpn === "string" && v.mpn.trim() ? v.mpn.trim().slice(0, 120) : null,
      rawOptions: v.raw_options && typeof v.raw_options === "object" ? v.raw_options : {},
      sourceVariantId: v.source_variant_id ?? null,
    }));
  if (variants.length > 0) {
    publishBlockers.push(
      `Confirm real stock for ${variants.length} imported variation(s) — source stock is a claim, not truth.`,
    );
  }

  return {

    title: titleNoBrand || toDisplayTitle(null, provider, now),
    titleNeedsReview,
    description,
    supplierPriceCents,
    currency,
    currencyNeedsReview: !currencyAllowed,
    images,
    brandClaim,
    brandClaimRemoved: brandRemovedFromTitle || brandRemovedFromDesc,
    gtin,
    mpn,
    identifiersNeedReview,
    productType:
      typeof raw.product_type === "string" && raw.product_type.trim()
        ? raw.product_type.trim().slice(0, 120)
        : null,
    variants,
    sourceProductId: raw.source_product_id ?? null,
    stockSignal: raw.stock_signal ?? null,
    shippingFacts: raw.shipping_facts ?? null,
    extractionConfidence: typeof raw.confidence === "number" ? raw.confidence : null,
    extractor: raw.extractor ?? null,
    extractionWarnings: Array.isArray(raw.warnings) ? raw.warnings.slice(0, 10) : [],
    sourceUrl: raw.url,

    provider,
    fetchedAt,
    fieldReview: {
      title: titleNeedsReview,
      description: !description || description.length < 40,
      price: true,
      currency: !currencyAllowed,
      images: true,
      identifiers: identifiersNeedReview,
      brand: Boolean(brandClaim),
    },
    publishBlockers,
    needsReview: true,
  };
}

export type ImportDraftRow = {
  slug: string;
  title: string;
  description: string | null;
  /** Always 0: the retail price is an owner decision, never a scrape output. */
  price_cents: 0;
  currency: AllowedStoreCurrency;
  /** Drafts are invisible until an explicit publish. Never true at import. */
  is_active: false;
  metadata: Record<string, unknown>;
};

/**
 * Build the `products` insert for an import draft. Pure, so the shape the
 * connector path writes is unit-testable without a database.
 *
 * The caller supplies the uniqueness suffix (server: random hex); purity
 * stays intact and tests stay deterministic.
 */
export function buildImportDraftRow(normalized: NormalizedImport, suffix: string): ImportDraftRow {
  const base = slugify(normalized.title) || "imported-draft";
  const cleanSuffix =
    suffix
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 8) || "draft";
  const tail = `-import-${cleanSuffix}`;
  const slug = `${base.slice(0, 120 - tail.length).replace(/-+$/, "")}${tail}`;
  return {
    slug,
    title: normalized.title,
    description: normalized.description,
    price_cents: 0,
    currency: normalized.currency,
    is_active: false,
    metadata: {
      import: {
        source_url: normalized.sourceUrl,
        provider: normalized.provider,
        fetched_at: normalized.fetchedAt,
        supplier_price_cents: normalized.supplierPriceCents,
        currency_needs_review: normalized.currencyNeedsReview,
        brand_claim: normalized.brandClaim,
        brand_claim_removed_from_copy: normalized.brandClaimRemoved,
        gtin_claim: normalized.gtin,
        mpn_claim: normalized.mpn,
        product_type_claim: normalized.productType,
        staged_image_urls: normalized.images,
        needs_review: true,
        field_review: normalized.fieldReview,
        publish_blockers: normalized.publishBlockers,
        source_product_id: normalized.sourceProductId,
        stock_signal_claim: normalized.stockSignal,
        shipping_facts_claim: normalized.shippingFacts,
        extractor: normalized.extractor,
        extraction_confidence: normalized.extractionConfidence,
        extraction_warnings: normalized.extractionWarnings,
        // Raw variation facts, including option dimensions ILWIR does not model.
        variant_claims: normalized.variants,

      },
    },
  };
}
