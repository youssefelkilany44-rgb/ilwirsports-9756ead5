/**
 * Spec038 Domain15: public Shopify Ajax Product API ingestion.
 * This is not Admin API access, catalog sync, or verified seller identity.
 * Ajax monetary numbers require independently verified presentment currency.
 */
import { asJsonObject, decodeEntities } from "@/lib/product-import-html";
import { emptyCanonical, scoreConfidence, type CanonicalProduct, type CanonicalVariant } from "@/lib/product-source-types";

const MAX_VARIANTS = 60; // existing ILWIR draft persistence limit
const productPath = /^(\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?products\/([a-z0-9][a-z0-9-]{0,254}))(?:\.js)?\/?$/i;

export function shopifyAjaxEndpoint(source: string): URL | null {
  try {
    const u = new URL(source);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const match = u.pathname.match(productPath);
    // Known hosted store, or explicit Ajax endpoint on a custom domain.
    // Generic /products/... pages remain generic.
    if (!match || (!u.hostname.toLowerCase().endsWith(".myshopify.com") && !u.pathname.endsWith(".js"))) return null;
    for (const [key, value] of u.searchParams) {
      if (key === "variant" && /^\d{1,24}$/.test(value)) continue;
      if (!/^(utm_[a-z0-9_]+|gclid|fbclid)$/i.test(key)) return null;
    }
    const result = new URL(u.origin);
    result.pathname = match[1] + ".js";
    return result;
  } catch { return null; }
}
function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const plain = decodeEntities(value
    .replace(/<(script|style|iframe|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " "))
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return plain ? plain.slice(0, max) : null;
}
function id(value: unknown): string | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  return typeof value === "string" && /^[1-9]\d{0,23}$/.test(value) ? value : null;
}
function image(value: unknown, endpoint: URL): string | null {
  const url = typeof value === "string" ? value : asJsonObject(value)?.src;
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const u = new URL(url, endpoint);
    return u.protocol === "https:" && !u.username && !u.password && !u.port ? u.toString() : null;
  } catch { return null; }
}
export function canonicalFromShopifyAjax(raw: unknown, source: string, now = new Date(), verifiedEndpoint?: URL): CanonicalProduct {
  const requested = shopifyAjaxEndpoint(source);
  const endpoint = verifiedEndpoint ?? requested;
  if (verifiedEndpoint && (!requested || verifiedEndpoint.origin !== requested.origin || verifiedEndpoint.pathname.split("/").pop() !== requested.pathname.split("/").pop())) {
    throw new Error("Shopify response did not prove the requested product origin.");
  }
  const p = asJsonObject(raw);
  const handle = endpoint?.pathname.match(productPath)?.[2];
  const productId = id(p?.id);
  const title = text(p?.title, 160);
  if (!endpoint || !handle || !p || p.handle !== handle || !productId || !title ||
      !Array.isArray(p.variants) || !Array.isArray(p.options) || !Array.isArray(p.images)) {
    throw new Error("Shopify Ajax response did not prove the requested product.");
  }
  const out = emptyCanonical(source, "generic", now);
  out.extractor = "shopify_ajax";
  out.raw_source_reference = endpoint.toString();
  out.source_product_id = productId;
  out.title = title;
  out.description = text(p.description, 5000);
  out.brand_claim = text(p.vendor, 200);
  out.product_type = text(p.type, 120);
  out.images = [...new Set(p.images.slice(0, 60).map(v => image(v, endpoint)).filter((v): v is string => Boolean(v)))].slice(0, 8);
  const optionNames = new Map<number, string>();
  for (const [index, item] of p.options.slice(0, 3).entries()) {
    const o = asJsonObject(item);
    const position = typeof o?.position === "number" ? o.position : index + 1;
    const name = text(typeof item === "string" ? item : o?.name, 80)?.toLowerCase();
    if (!Number.isInteger(position) || position < 1 || position > 3 || !name ||
        ["__proto__", "constructor", "prototype"].includes(name)) continue;
    optionNames.set(position, name);
  }
  const seen = new Set<string>();
  let refusedVariants = 0;
  out.variants = p.variants.slice(0, MAX_VARIANTS).flatMap((row): CanonicalVariant[] => {
    const v = asJsonObject(row);
    const variantId = id(v?.id);
    if (!v || !variantId || seen.has(variantId)) { refusedVariants++; return []; }
    seen.add(variantId);
    const entries: Array<[string,string]> = [];
    let size: string | null = null, color: string | null = null;
    for (const [position, name] of optionNames) {
      const value = text(v["option" + position] ?? (Array.isArray(v.options) ? v.options[position - 1] : null), 100);
      if (!value) continue;
      if (name === "size") size = value;
      else if (name === "color" || name === "colour") color = value;
      else entries.push([name, value]);
    }
    return [{source_variant_id: variantId, size, color, sku: text(v.sku, 80),
      price_cents: null, stock: null, gtin: typeof v.barcode === "string" && /^\d{8,14}$/.test(v.barcode) ? v.barcode : null,
      mpn: null, image_url: image(v.featured_image, endpoint), raw_options: Object.fromEntries(entries)}];
  });
  if (typeof p.available === "boolean") out.stock_signal = p.available ? "in_stock" : "out_of_stock";
  if (p.variants.length > MAX_VARIANTS) out.warnings.push("Only the first 60 source variants fit the current draft contract; review the full source list before approval.");
  if (refusedVariants) out.warnings.push("Some source variants had missing or repeated identifiers and were not imported.");
  out.warnings.push("Shopify Ajax prices use presentment currency; no prices or currency were inferred.");
  out.warnings.push("Source availability is a claim, not stock quantity. Image reuse rights require confirmation.");
  if (p.requires_selling_plan === true || p.variants.some(row => asJsonObject(row)?.requires_selling_plan === true)) {
    out.warnings.push("Source requires a selling plan for at least one selection; subscription terms are not imported.");
  }
  out.confidence = scoreConfidence(out);
  return out;
}
