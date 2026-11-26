/**
 * Canonical product ingestion contract (client-safe types only).
 *
 * Every extractor — direct HTML, public reader, Apify actor, dataset — must
 * return this exact shape. The admin UI, the MCP tools and the draft writer all
 * read the canonical payload, never an extractor-specific one.
 *
 * Rules the shape encodes:
 *  - Unknown is `null` or an empty array. Never a guess, never a placeholder.
 *  - `supplier_price_cents` is the SUPPLIER cost, not the ILWIR retail price.
 *  - `confidence` and `warnings` travel with the facts so review sees them.
 */

export type ImportSourceProvider =
  | "aliexpress"
  | "shopee"
  | "amazon"
  | "lazada"
  | "tiktok"
  | "pinduoduo"
  | "temu"
  | "generic";

/** Which extraction strategy produced (or attempted) the payload. */
export type ExtractorKind = "direct_html" | "public_reader" | "apify_actor" | "apify_dataset" | "firecrawl_product" | "shopify_ajax";

export type CanonicalVariant = {
  source_variant_id: string | null;
  size: string | null;
  color: string | null;
  sku: string | null;
  price_cents: number | null;
  /** Real stock only. `null` = the source did not prove a stock number. */
  stock: number | null;
  gtin: string | null;
  mpn: string | null;
  image_url: string | null;
  /** Option dimensions ILWIR does not model (e.g. "length", "bundle"). Kept, never dropped. */
  raw_options: Record<string, string>;
};

export type CanonicalProduct = {
  source_url: string;
  source_provider: ImportSourceProvider;
  source_product_id: string | null;
  title: string | null;
  description: string | null;
  images: string[];
  currency: string | null;
  supplier_price_cents: number | null;
  brand_claim: string | null;
  product_type: string | null;
  gtin: string | null;
  mpn: string | null;
  variants: CanonicalVariant[];
  /** "in_stock" | "out_of_stock" | null when the source proved nothing. */
  stock_signal: "in_stock" | "out_of_stock" | null;
  shipping_facts: Record<string, string | number> | null;
  extracted_at: string;
  /** 0..1 — share of the canonical fields the extractor actually proved. */
  confidence: number;
  warnings: string[];
  extractor: ExtractorKind | null;
  raw_source_reference: string | null;
};

export type ImportStage =
  | "detect"
  | "normalize"
  | "direct"
  | "public_reader"
  | "apify_actor"
  | "apify_dataset"
  | "firecrawl_product"
  | "shopify_ajax"
  | "variants"
  | "media";

export type ImportAttempt = {
  stage: ImportStage;
  status: "success" | "skipped" | "failed";
  detail: string;
};

/** Machine-readable recovery paths. The UI renders the buttons, not raw jargon. */
export type RecoveryAction =
  | "retry_browser_import"
  | "retry_firecrawl_import"
  | "upload_images"
  | "import_dataset_advanced"
  | "enter_manually";

export function detectSourceProvider(urlStr: string): ImportSourceProvider {
  try {
    const host = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, "");
    const isHost = (root: string) => host === root || host.endsWith(`.${root}`);
    if (isHost("pinduoduo.com") || isHost("yangkeduo.com")) return "pinduoduo";
    if (isHost("temu.com") || isHost("temu.to")) return "temu";
    if (host.includes("aliexpress.")) return "aliexpress";
    if (host === "shopee.com.my" || host.includes("shopee.")) return "shopee";
    if (host.includes("amazon.")) return "amazon";
    if (host.includes("lazada.")) return "lazada";
    if (host.includes("tiktok.")) return "tiktok";
    return "generic";
  } catch {
    return "generic";
  }
}

/** Marketplaces that serve product truth only to a real browser / anti-bot bypass. */
export function isProtectedMarketplace(provider: ImportSourceProvider): boolean {
  return (
    provider === "shopee" ||
    provider === "aliexpress" ||
    provider === "amazon" ||
    provider === "lazada" ||
    provider === "pinduoduo" ||
    provider === "temu"
  );
}

/** Source product id from the URL alone, when the marketplace encodes one. */
export function sourceProductIdFromUrl(urlStr: string): string | null {
  try {
    const u = new URL(urlStr);
    const path = u.pathname;
    const provider = detectSourceProvider(urlStr);
    // These marketplaces commonly identify the product in a query parameter.
    // Keep the original link/query; never interpret an arbitrary site parameter as a product ID.
    if (provider === "pinduoduo" || provider === "temu") {
      const productId = u.searchParams.get("goods_id") ?? u.searchParams.get("goodsId");
      if (productId && /^\d{5,24}$/.test(productId)) return productId;
    }
    const ali = path.match(/\/item\/(\d+)\.html/i)?.[1];
    if (ali) return ali;
    // Shopee: /product/<shopId>/<itemId> or /...-i.<shopId>.<itemId>
    const shopeeI = path.match(/-i\.(\d+)\.(\d+)/);
    if (shopeeI) return `${shopeeI[1]}.${shopeeI[2]}`;
    const shopeeP = path.match(/\/product\/(\d+)\/(\d+)/);
    if (shopeeP) return `${shopeeP[1]}.${shopeeP[2]}`;
    const asin = path.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i)?.[1];
    if (asin) return asin.toUpperCase();
    return null;
  } catch {
    return null;
  }
}

export function emptyCanonical(
  url: string,
  provider: ImportSourceProvider,
  now: Date = new Date(),
): CanonicalProduct {
  return {
    source_url: url,
    source_provider: provider,
    source_product_id: sourceProductIdFromUrl(url),
    title: null,
    description: null,
    images: [],
    currency: null,
    supplier_price_cents: null,
    brand_claim: null,
    product_type: null,
    gtin: null,
    mpn: null,
    variants: [],
    stock_signal: null,
    shipping_facts: null,
    extracted_at: now.toISOString(),
    confidence: 0,
    warnings: [],
    extractor: null,
    raw_source_reference: null,
  };
}

/** True when the extractor proved at least one real product fact. */
export function hasProductTruth(p: CanonicalProduct): boolean {
  return Boolean(p.title || p.description || p.images.length > 0);
}

/** Share of canonical fields actually proven — never a marketing number. */
export function scoreConfidence(p: CanonicalProduct): number {
  const checks = [
    Boolean(p.title),
    Boolean(p.description && p.description.length >= 40),
    p.images.length > 0,
    p.supplier_price_cents != null,
    Boolean(p.currency),
    p.variants.length > 0,
    Boolean(p.source_product_id),
  ];
  const hits = checks.filter(Boolean).length;
  return Math.round((hits / checks.length) * 100) / 100;
}
