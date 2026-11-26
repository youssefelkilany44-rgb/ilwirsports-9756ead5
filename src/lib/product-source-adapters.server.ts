/**
 * Product source adapters — SERVER ONLY.
 *
 * `*.server.ts` is blocked from the client bundle, so nothing here can ship to
 * a browser. Heavy crawling never runs in-process either: protected
 * marketplaces are delegated to an external Apify Actor through the Lovable
 * connector gateway. No Playwright/Crawlee dependency enters this repo.
 *
 * Contract: every adapter answers `canHandle(url)` and returns a
 * CanonicalProduct from `extract(url, ctx)` — same shape for every source.
 *
 * Order of preference per URL is decided by `adaptersForUrl`:
 *   protected marketplace -> apify actor -> public reader -> direct html
 *   generic public page   -> direct html -> public reader
 *
 * Truth rules: a field the source did not prove stays null. An adapter that
 * cannot read the page throws; the router records the failed attempt and moves
 * on. When every adapter fails the caller fails closed with recovery actions.
 */
import {
  emptyCanonical,
  hasProductTruth,
  isProtectedMarketplace,
  scoreConfidence,
  sourceProductIdFromUrl,
  detectSourceProvider,
  type CanonicalProduct,
  type CanonicalVariant,
  type ExtractorKind,
  type ImportSourceProvider,
} from "@/lib/product-source-types";
import {
  asJsonObject,
  extractFirstImgs,
  extractJsonLd,
  extractMeta,
  extractTitle,
  findProductSchema,
  type JsonObject,
} from "@/lib/product-import-html";
import { parsePublicReaderProduct } from "@/lib/product-import-reader";
import { canonicalFromShopifyAjax, shopifyAjaxEndpoint } from "@/lib/shopify-ajax-import";
import { effectiveImportResponseUrl, ImportSafetyError, type ImportFetchPolicy } from "@/lib/import-fetch-safety";

export type AdapterContext = {
  /** SSRF-guarded fetch with redirect handling, supplied by the caller. */
  fetchSafe: (url: string, init?: RequestInit, timeoutMs?: number, policy?: ImportFetchPolicy) => Promise<Response>;
  now?: Date;
};

export type ProductSourceAdapter = {
  provider: ImportSourceProvider | "any";
  extractor: ExtractorKind;
  canHandle: (url: string) => boolean;
  extract: (url: string, ctx: AdapterContext) => Promise<CanonicalProduct>;
};

const GATEWAY_URL = "https://connector-gateway.lovable.dev/apify";

/** Default public Actors per marketplace; overridable without a code change. */
const DEFAULT_ACTORS: Partial<Record<ImportSourceProvider, string>> = {
  shopee: "easyapi~shopee-product-scraper",
  aliexpress: "epctex~aliexpress-scraper",
  amazon: "junglee~amazon-crawler",
  lazada: "easyapi~lazada-product-scraper",
};

export function configuredActorFor(provider: ImportSourceProvider): string | null {
  const envKey = `APIFY_ACTOR_${provider.toUpperCase()}`;
  const fromEnv = process.env[envKey];
  if (typeof fromEnv === "string" && fromEnv.trim()) return fromEnv.trim();
  return DEFAULT_ACTORS[provider] ?? null;
}

export function apifyCredentials(): { lovableKey: string; connectionKey: string } | null {
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["APIFY_API_KEY"];
  if (!lovableKey || !connectionKey) return null;
  return { lovableKey, connectionKey };
}

// ---------------------------------------------------------------- helpers

function num(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function pick(o: unknown, keys: string[]): unknown {
  const root = asJsonObject(o);
  for (const k of keys) {
    const v = k.split(".").reduce<unknown>((value, part) => {
      const object = asJsonObject(value);
      return object?.[part];
    }, root);
    if (v != null && v !== "") return v;
  }
  return null;
}

function collectImages(o: unknown): string[] {
  const out: string[] = [];
  const push = (v: unknown) => {
    if (!v) return;
    if (typeof v === "string") out.push(v);
    else {
      const object = asJsonObject(v);
      const s = object?.url ?? object?.src ?? object?.image ?? object?.imageUrl;
      if (typeof s === "string") out.push(s);
    }
  };
  const object = asJsonObject(o);
  for (const k of [
    "images",
    "image",
    "imageUrls",
    "imageUrl",
    "media",
    "photos",
    "pictures",
    "gallery",
    "thumbnails",
    "mainImage",
  ]) {
    const v = object?.[k];
    if (Array.isArray(v)) v.forEach(push);
    else push(v);
  }
  return Array.from(new Set(out.filter((s) => /^https?:/i.test(s)))).slice(0, 10);
}

const SIZE_KEYS = ["size", "sizes", "saiz", "shoe size", "clothing size"];
const COLOR_KEYS = ["color", "colour", "warna"];

/** Map arbitrary marketplace option objects onto the ILWIR variant model. */
export function mapVariantOptions(raw: unknown): CanonicalVariant {
  const source = asJsonObject(raw) ?? {};
  const options: Record<string, string> = {};
  const optionSources = [
    source.options,
    source.attributes,
    source.properties,
    source.variation,
    source.specs,
  ];
  for (const src of optionSources) {
    if (Array.isArray(src)) {
      for (const entry of src) {
        const entryObject = asJsonObject(entry);
        const name = str(entryObject?.name ?? entryObject?.key ?? entryObject?.type);
        const value = str(entryObject?.value ?? entryObject?.option ?? entryObject?.val);
        if (name && value) options[name.toLowerCase()] = value;
      }
    } else if (src && typeof src === "object") {
      for (const [k, v] of Object.entries(src)) {
        const value = str(v);
        if (value) options[k.toLowerCase()] = value;
      }
    }
  }
  const direct = (keys: string[]) => {
    for (const k of keys) {
      const v = str(source[k]) ?? str(options[k]);
      if (v) return v;
    }
    return null;
  };
  const size = direct(SIZE_KEYS);
  const color = direct(COLOR_KEYS);
  // Only the dimensions ILWIR does NOT model stay in raw_options — the mapped
  // ones would otherwise be duplicated and drift on edit.
  const known = new Set([...SIZE_KEYS, ...COLOR_KEYS]);
  const rawOptions: Record<string, string> = {};
  for (const [k, v] of Object.entries(options)) if (!known.has(k)) rawOptions[k] = v;

  const price = num(pick(source, ["price_cents", "priceCents"]))
    ? Math.round(Number(pick(source, ["price_cents", "priceCents"])))
    : (() => {
        const unit = num(pick(source, ["price", "salePrice", "currentPrice", "price.value"]));
        return unit != null ? Math.round(unit * 100) : null;
      })();

  const stockRaw = pick(source, ["stock", "quantity", "availableQuantity", "inventory", "qty"]);
  const stockNum = typeof stockRaw === "number" ? stockRaw : num(stockRaw);

  return {
    source_variant_id: str(pick(source, ["id", "variantId", "modelId", "sku_id", "skuId"])),
    size,
    color,
    sku: str(pick(source, ["sku", "skuCode", "model", "modelName"])),
    price_cents: price,
    stock: stockNum != null && Number.isFinite(stockNum) ? Math.max(0, Math.round(stockNum)) : null,
    gtin: (() => {
      const g = str(pick(source, ["gtin", "gtin13", "ean", "upc"]));
      return g && /^\d{8,14}$/.test(g) ? g : null;
    })(),
    mpn: str(pick(source, ["mpn", "partNumber"])),
    image_url: (() => {
      const imgs = collectImages(source);
      return imgs[0] ?? null;
    })(),
    raw_options: rawOptions,
  };
}

function dedupeVariants(list: CanonicalVariant[]): CanonicalVariant[] {
  const seen = new Set<string>();
  const out: CanonicalVariant[] = [];
  for (const v of list) {
    const key = JSON.stringify([v.source_variant_id, v.size, v.color, v.sku]);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out.slice(0, 60);
}

// ---------------------------------------------------------- direct HTML

export const directHtmlAdapter: ProductSourceAdapter = {
  provider: "any",
  extractor: "direct_html",
  canHandle: () => true,
  async extract(url, ctx) {
    const provider = detectSourceProvider(url);
    const out = emptyCanonical(url, provider, ctx.now);
    out.extractor = "direct_html";
    out.raw_source_reference = url;

    const res = await ctx.fetchSafe(url);
    if (!res.ok) throw new Error(`The source returned HTTP ${res.status}.`);
    const html = await res.text();

    const product = findProductSchema(extractJsonLd(html));
    if (product) {
      out.title = str(product.name);
      out.description = str(product.description);
      const img = product.image;
      if (typeof img === "string") out.images.push(img);
      else if (Array.isArray(img))
        out.images.push(...img.filter((x): x is string => typeof x === "string"));
      else {
        const imageObject = asJsonObject(img);
        if (typeof imageObject?.url === "string") out.images.push(imageObject.url);
      }
      const brandObject = asJsonObject(product.brand);
      const brand = typeof product.brand === "string" ? product.brand : brandObject?.name;
      out.brand_claim = str(brand);
      out.product_type = str(product.category);
      const gtin =
        product.gtin14 || product.gtin13 || product.gtin12 || product.gtin8 || product.gtin;
      if (typeof gtin === "string" && /^\d{8,14}$/.test(gtin)) out.gtin = gtin;
      out.mpn = str(product.mpn);

      const offerList: JsonObject[] = Array.isArray(product.offers)
        ? product.offers.map(asJsonObject).filter((offer): offer is JsonObject => offer !== null)
        : [asJsonObject(product.offers)].filter((offer): offer is JsonObject => offer !== null);
      const first = offerList[0];
      if (first) {
        const price = num(first.price ?? first.lowPrice);
        if (price != null) out.supplier_price_cents = Math.round(price * 100);
        out.currency = str(first.priceCurrency);
        const availability = String(first.availability ?? "").toLowerCase();
        if (availability.includes("instock")) out.stock_signal = "in_stock";
        else if (availability.includes("outofstock") || availability.includes("soldout"))
          out.stock_signal = "out_of_stock";
      }
      // JSON-LD offers can enumerate real variants (one offer per SKU).
      if (offerList.length > 1) {
        out.variants = dedupeVariants(
          offerList.map((offer) =>
            mapVariantOptions({
              id: offer.sku ?? offer["@id"] ?? null,
              sku: offer.sku ?? null,
              price: offer.price ?? null,
              gtin: offer.gtin13 ?? offer.gtin ?? null,
              mpn: offer.mpn ?? null,
              options: { name: str(offer.name) ?? "" },
            }),
          ),
        );
      }
    }

    if (!out.title) {
      out.title =
        extractMeta(html, "property", "og:title") ||
        extractMeta(html, "name", "twitter:title") ||
        extractTitle(html);
    }
    if (!out.description) {
      out.description =
        extractMeta(html, "property", "og:description") ||
        extractMeta(html, "name", "twitter:description") ||
        extractMeta(html, "name", "description");
    }
    if (out.images.length === 0) {
      const og =
        extractMeta(html, "property", "og:image") || extractMeta(html, "name", "twitter:image");
      if (og) out.images.push(og);
    }
    if (out.supplier_price_cents == null) {
      const p = extractMeta(html, "property", "product:price:amount");
      const c = extractMeta(html, "property", "product:price:currency");
      const n = p ? Number(p) : NaN;
      if (Number.isFinite(n) && n > 0) out.supplier_price_cents = Math.round(n * 100);
      if (c) out.currency = c;
    }
    if (out.images.length === 0) out.images.push(...extractFirstImgs(html, url, 4));

    out.images = Array.from(
      new Set(
        out.images
          .map((u) => {
            try {
              return new URL(u, url).toString();
            } catch {
              return null;
            }
          })
          .filter((u): u is string => !!u),
      ),
    ).slice(0, 8);

    if (!hasProductTruth(out)) throw new Error("The page exposed no product fields.");
    out.confidence = scoreConfidence(out);
    return out;
  },
};

// -------------------------------------------------------- public reader

export const publicReaderAdapter: ProductSourceAdapter = {
  provider: "any",
  extractor: "public_reader",
  canHandle: () => true,
  async extract(url, ctx) {
    const provider = detectSourceProvider(url);
    const out = emptyCanonical(url, provider, ctx.now);
    out.extractor = "public_reader";
    const readerUrl = `https://r.jina.ai/${url}`;
    out.raw_source_reference = readerUrl;
    const res = await ctx.fetchSafe(
      readerUrl,
      { headers: { Accept: "text/plain", "X-Return-Format": "markdown" } },
      22_000,
    );
    if (!res.ok) throw new Error(`Public reader returned ${res.status}`);
    const markdown = (await res.text()).slice(0, 250_000);
    const parsed = parsePublicReaderProduct(markdown);
    out.title = parsed.title;
    out.description = parsed.description;
    out.images = parsed.images;
    out.supplier_price_cents = parsed.price_cents;
    out.currency = parsed.currency;
    if (!hasProductTruth(out)) throw new Error("Reader returned no product fields");
    out.warnings.push(
      "Read through a public text reader: variants, stock and shipping were not available.",
    );
    out.confidence = scoreConfidence(out);
    return out;
  },
};

// ----------------------------------------------------------- apify actor

/** Normalize one Apify dataset item (actor run OR pasted dataset) to canonical. */
export function canonicalFromApifyItem(
  item: unknown,
  url: string,
  provider: ImportSourceProvider,
  extractor: ExtractorKind,
  now?: Date,
): CanonicalProduct {
  const out = emptyCanonical(url, provider, now);
  out.extractor = extractor;
  out.title = str(pick(item, ["title", "name", "productName", "product_title", "product.name"]));
  out.description = str(
    pick(item, [
      "description",
      "productDescription",
      "descriptionHtml",
      "details",
      "longDescription",
    ]),
  );
  out.images = collectImages(item);
  const unit = num(
    pick(item, [
      "price",
      "priceValue",
      "price.amount",
      "price.value",
      "currentPrice",
      "salePrice",
      "minPrice",
      "offers.price",
    ]),
  );
  out.supplier_price_cents = unit != null ? Math.round(unit * 100) : null;
  out.currency = str(pick(item, ["currency", "currencyCode", "price.currency", "priceCurrency"]));
  out.brand_claim = str(
    pick(item, ["brand", "brand.name", "manufacturer", "shop.name", "seller.name"]),
  );
  out.product_type = str(pick(item, ["category", "categoryName", "productType", "breadcrumb"]));
  const gtin = str(pick(item, ["gtin", "gtin13", "ean", "upc"]));
  out.gtin = gtin && /^\d{8,14}$/.test(gtin) ? gtin : null;
  out.mpn = str(pick(item, ["mpn", "partNumber", "model"]));
  out.source_product_id =
    str(pick(item, ["itemId", "productId", "id", "asin", "sku"])) ?? sourceProductIdFromUrl(url);

  const variantSource =
    pick(item, ["variants", "variations", "models", "skus", "tierVariations", "options"]) ?? [];
  if (Array.isArray(variantSource) && variantSource.length > 0) {
    out.variants = dedupeVariants(variantSource.map(mapVariantOptions));
  }

  const stockRaw = pick(item, ["stock", "quantity", "availableQuantity", "inStock"]);
  if (typeof stockRaw === "boolean") out.stock_signal = stockRaw ? "in_stock" : "out_of_stock";
  else {
    const n = num(stockRaw);
    if (n != null) out.stock_signal = n > 0 ? "in_stock" : "out_of_stock";
  }

  const shippingFrom = str(pick(item, ["shipFrom", "shippingFrom", "location", "shipping.from"]));
  const shippingFee = num(pick(item, ["shippingFee", "shipping.price", "deliveryFee"]));
  if (shippingFrom || shippingFee != null) {
    out.shipping_facts = {
      ...(shippingFrom ? { ships_from: shippingFrom } : {}),
      ...(shippingFee != null ? { fee_cents: Math.round(shippingFee * 100) } : {}),
    };
  }

  out.raw_source_reference = str(pick(item, ["url", "productUrl", "link", "permalink"])) ?? url;
  out.confidence = scoreConfidence(out);
  return out;
}

export const apifyActorAdapter: ProductSourceAdapter = {
  provider: "any",
  extractor: "apify_actor",
  canHandle: (url) => {
    const provider = detectSourceProvider(url);
    return isProtectedMarketplace(provider) && !!configuredActorFor(provider);
  },
  async extract(url, ctx) {
    const provider = detectSourceProvider(url);
    const actorId = configuredActorFor(provider);
    if (!actorId) throw new Error(`No extraction Actor is configured for ${provider}.`);
    const creds = apifyCredentials();
    if (!creds) {
      throw new Error(
        "Browser-capable marketplace extraction is not connected yet (Apify connection missing).",
      );
    }

    const res = await ctx.fetchSafe(
      `${GATEWAY_URL}/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items?timeout=110&maxItems=1`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.lovableKey}`,
          "X-Connection-Api-Key": creds.connectionKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ startUrls: [{ url }], maxItems: 1 }),
      },
      115_000,
    );
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(
        `Marketplace extraction service returned ${res.status}: ${body.slice(0, 200)}`,
      );
    }
    const json: unknown = await res.json().catch(() => null);
    const jsonObject = asJsonObject(json);
    const items: JsonObject[] = Array.isArray(json)
      ? json.map(asJsonObject).filter((item): item is JsonObject => item !== null)
      : Array.isArray(jsonObject?.items)
        ? jsonObject.items.map(asJsonObject).filter((item): item is JsonObject => item !== null)
        : [];
    if (items.length === 0) throw new Error("The extraction Actor returned no product item.");
    const canonical = canonicalFromApifyItem(items[0], url, provider, "apify_actor", ctx.now);
    canonical.raw_source_reference = `apify:${actorId}`;
    if (!hasProductTruth(canonical))
      throw new Error("The extraction Actor returned no product truth.");
    return canonical;
  },
};

// ---------------------------------------------------------- Shopify Ajax
export const shopifyAjaxAdapter: ProductSourceAdapter = {
  provider: "any",
  extractor: "shopify_ajax",
  canHandle: url => shopifyAjaxEndpoint(url) !== null,
  async extract(url, ctx) {
    const endpoint = shopifyAjaxEndpoint(url);
    if (!endpoint) throw new Error("Not a supported public Shopify product URL.");
    const response = await ctx.fetchSafe(endpoint.toString(), { headers: { Accept: "application/json" } }, undefined, { sameOriginRedirects: true });
    if (!response.ok) throw new Error("Shopify Ajax returned HTTP " + response.status + ".");
    const effective = effectiveImportResponseUrl(response);
    if (!effective) throw new ImportSafetyError("Shopify response lacks guarded final-hop provenance.");
    const actual = shopifyAjaxEndpoint(effective);
    if (!actual || actual.origin !== endpoint.origin || actual.pathname.split("/").pop() !== endpoint.pathname.split("/").pop()) {
      throw new ImportSafetyError("Shopify response changed the requested product identity.");
    }
    const raw: unknown = await response.json();
    const product = canonicalFromShopifyAjax(raw, url, ctx.now, actual);
    return product;
  },
};

// --------------------------------------------------------------- routing

/** Ordered adapters for a URL. First success wins; failures are recorded. */
export function adaptersForUrl(url: string): ProductSourceAdapter[] {
  const provider = detectSourceProvider(url);
  if (isProtectedMarketplace(provider)) {
    // A JS/anti-bot marketplace is never treated as a static HTML page first.
    return [apifyActorAdapter, publicReaderAdapter, directHtmlAdapter].filter((a) =>
      a.canHandle(url),
    );
  }
  if (shopifyAjaxAdapter.canHandle(url)) return [shopifyAjaxAdapter, directHtmlAdapter, publicReaderAdapter];
  return [directHtmlAdapter, publicReaderAdapter];
}
