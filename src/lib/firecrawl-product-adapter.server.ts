/**
 * Spec036 A40/A42/A43: opt-in, server-side Firecrawl v2 product preview.
 * Only authenticated store staff can reach this through existing guarded
 * routes / MCP. The adapter has NO write/publish or media rehosting actions.
 * Explicitly configured production secret + feature gate are required to
 * avoid spending external credits on every URL import automatically.
 *
 * Official contract: POST /v2/scrape formats:["product"] returns
 * { success:true, data:{ product:{ title, variants:[{price, values,
 * availability,images}] } } }. Missing facts stay null.
 */
import {
  detectSourceProvider, emptyCanonical, hasProductTruth, scoreConfidence,
  sourceProductIdFromUrl, type CanonicalProduct, type CanonicalVariant,
} from "@/lib/product-source-types";
import type { ProductSourceAdapter } from "@/lib/product-source-adapters.server";

type Obj = Record<string, unknown>;
function obj(v: unknown): Obj | null {
  return v && typeof v === "object" && !Array.isArray(v) ? v as Obj : null;
}
function string(v: unknown, max = 500): string | null {
  return typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
}
function moneyCents(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100_000
    ? Math.round(v * 100) : null;
}
function currency(v: unknown): string | null {
  const c = string(v, 16)?.toUpperCase() ?? null;
  return c && /^[A-Z]{3}$/.test(c) ? c : null;
}
function safeImage(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password ? u.toString() : null;
  } catch { return null; }
}
function imageUrls(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((item) =>
    safeImage(typeof item === "string" ? item : obj(item)?.url)
  ).filter((u): u is string => Boolean(u)))].slice(0, 8);
}

export function canonicalFromFirecrawlProduct(raw: unknown, requestedUrl: string, now = new Date()): CanonicalProduct {
  const product = obj(raw);
  const out = emptyCanonical(requestedUrl, detectSourceProvider(requestedUrl), now);
  out.extractor = "firecrawl_product";
  out.raw_source_reference = "firecrawl:v2/product";
  out.title = string(product?.title, 160);
  out.description = string(product?.description, 8000);
  out.brand_claim = string(product?.brand, 200);
  out.product_type = string(product?.category, 240);
  out.source_product_id = sourceProductIdFromUrl(requestedUrl);

  const variantRows = Array.isArray(product?.variants) ? product.variants.slice(0, 60) : [];
  const currencies = new Set<string>();
  const amounts = new Set<number>();
  const stockSignals = new Set<boolean>();
  const images: string[] = [];
  out.variants = variantRows.map((row): CanonicalVariant | null => {
    const v = obj(row);
    if (!v) return null;
    const values = obj(v.values) ?? {};
    const opts: Record<string,string> = {};
    for (const [k,value] of Object.entries(values).slice(0, 12)) {
      const s = string(value, 100);
      if (s) opts[k.toLowerCase()] = s;
    }
    const price = obj(v.price);
    const cents = moneyCents(price?.amount);
    const ccy = currency(price?.currency);
    if (cents !== null && ccy) { currencies.add(ccy); amounts.add(cents); }
    const availability = obj(v.availability);
    if (typeof availability?.inStock === "boolean") stockSignals.add(availability.inStock);
    const variantImages = imageUrls(v.images);
    images.push(...variantImages);
    const size = opts.size ?? null;
    const color = opts.color ?? opts.colour ?? null;
    delete opts.size; delete opts.color; delete opts.colour;
    return {
      source_variant_id: string(v.id, 120),
      size, color, sku: string(v.sku, 80),
      price_cents: cents, stock: null,
      gtin: null, mpn: null,
      image_url: variantImages[0] ?? null,
      raw_options: opts,
    };
  }).filter((v): v is CanonicalVariant => v !== null);
  out.images = [...new Set(images)].slice(0, 8);
  // Only one actually sourced price/currency across variants may become
  // the overall supplier price. Different variant fees remain separate.
  if (currencies.size === 1) out.currency = [...currencies][0];
  if (currencies.size === 1 && amounts.size === 1) out.supplier_price_cents = [...amounts][0];
  if (stockSignals.size === 1) out.stock_signal = stockSignals.has(true) ? "in_stock" : "out_of_stock";
  if (amounts.size > 1) out.warnings.push("Variant prices differ; no single supplier price was inferred.");
  if (!out.currency) out.warnings.push("Currency is unverified; confirm source currency before pricing.");
  out.warnings.push("Source images require reuse rights; do not brand or rehost without permission.");
  out.confidence = scoreConfidence(out);
  return out;
}

export function firecrawlImportConfigured(env: Record<string,string|undefined> = process.env) {
  return env.ILWIR_FIRECRAWL_IMPORT_ENABLED === "1" && Boolean(env.FIRECRAWL_API_KEY?.trim());
}

export const firecrawlProductAdapter: ProductSourceAdapter = {
  provider: "any",
  extractor: "firecrawl_product",
  canHandle: () => true,
  async extract(url, ctx) {
    if (!firecrawlImportConfigured()) {
      throw new Error("Firecrawl product import is not configured for this project. Link the project and enable its server-side credentials before retrying.");
    }
    // External crawler must not be handed internal/local user-provided URLs.
    const { assertSafeUrl } = await import("@/lib/ssrf-guard.server");
    await assertSafeUrl(url);
    const res = await ctx.fetchSafe("https://api.firecrawl.dev/v2/scrape", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ url, formats: ["product"], onlyMainContent: true }),
    }, 25_000);
    if (!res.ok) throw new Error(`Firecrawl returned HTTP ${res.status}; no draft created.`);
    const raw: unknown = await res.json().catch(() => null);
    const result = obj(raw);
    if (result?.success !== true) throw new Error("Firecrawl failed to scrape the public product page.");
    const product = obj(result?.data)?.product;
    if (!product) throw new Error("Firecrawl did not find an attributable product on this page.");
    const canonical = canonicalFromFirecrawlProduct(product, url, ctx.now);
    if (!hasProductTruth(canonical)) throw new Error("Firecrawl returned no usable product facts.");
    return canonical;
  },
};
