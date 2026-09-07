/**
 * Product Import — admin "Import from URL" + AI polish.
 *
 * - importProductFromUrl: best-effort fetch + parse (JSON-LD > OG/Twitter > <img>).
 *   Times out at ~8s. Never throws on parse failure — returns whatever was found
 *   plus a `degraded` flag and human message so the UI can prefill partially.
 * - rehostImageToStore: download a remote image, compress lightly, upload to the
 *   PUBLIC `store-assets` bucket, return the public URL. Used so imported images
 *   persist even if the source site removes them.
 * - polishProductCopy: rewrites title + description into clean on-brand store
 *   copy via Lovable AI gateway (same auth + 429/402 mapping as other AI fns).
 *
 * All three are admin-gated (assertStaff: admin | store_manager).
 * Imports land as DRAFTS — these fns never publish.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
// SSRF guard lives under src/server/ so its `node:*` imports are stripped
// from the client bundle. Load lazily inside handlers.
async function assertSafeUrl(url: string): Promise<void> {
  const mod = await import("@/server/ssrf-guard");
  return mod.assertSafeUrl(url);
}
// Runtime-only equivalent of `instanceof SsrfBlockedError`. Cannot use
// `instanceof` because importing the class statically would drag node:dns/net
// into the client bundle.
function isSsrfBlockedError(e: unknown): boolean {
  return !!e && typeof e === "object" && (e as { name?: string }).name === "SsrfBlockedError";
}
const SsrfBlockedError = {
  [Symbol.hasInstance]: (v: unknown) => isSsrfBlockedError(v),
} as unknown as {
  new (...args: unknown[]): Error;
};
import { cleanImportedProductTitle } from "@/lib/store-product-copy";
import { parsePublicReaderProduct } from "@/lib/product-import-reader";
import {
  normalizeImportedProduct,
  buildImportDraftRow,
  type NormalizedImport,
} from "@/lib/product-import-normalize";
import { productSchema } from "@/lib/store-product-schema";

const STAFF = ["admin", "store_manager"] as const;

async function assertStoreStaff(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => r.role);
  if (!roles.some((r) => (STAFF as readonly string[]).includes(r))) {
    throw new Error("Staff access required");
  }
}

const FETCH_TIMEOUT_MS = 8000;
const UA = "Mozilla/5.0 (compatible; ILWIRBot/1.0; +https://ilwirsports.app)";

type MarketplaceProvider = "aliexpress" | "shopee" | "amazon" | "tiktok" | "generic";
type ImportAttempt = {
  stage: "normalize" | "direct" | "public_reader";
  status: "success" | "skipped" | "failed";
  detail: string;
};

function marketplaceProvider(urlStr: string): MarketplaceProvider {
  const host = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, "");
  if (host.includes("aliexpress.")) return "aliexpress";
  if (host === "shopee.com.my" || host.endsWith(".shopee.com.my")) return "shopee";
  if (host.includes("amazon.")) return "amazon";
  if (host.includes("tiktok.")) return "tiktok";
  return "generic";
}

function importCandidates(urlStr: string): string[] {
  const source = new URL(urlStr);
  source.hash = "";
  const provider = marketplaceProvider(source.toString());
  const candidates: string[] = [];

  if (provider === "aliexpress") {
    const itemId = source.pathname.match(/\/item\/(\d+)\.html/i)?.[1];
    if (itemId) {
      candidates.push(`https://www.aliexpress.com/item/${itemId}.html`);
      candidates.push(`https://www.aliexpress.us/item/${itemId}.html`);
    }
  }

  // Tracking parameters make marketplace bot checks less predictable and add no product truth.
  if (provider !== "generic") source.search = "";
  candidates.push(source.toString());
  return Array.from(new Set(candidates)).slice(0, 3);
}

function isInputItselfPrivate(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return (
      !["http:", "https:"].includes(u.protocol) ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^(127\.|10\.|192\.168\.|169\.254\.)/.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host === "::1"
    );
  } catch {
    return true;
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit, ms = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    let current = url;
    for (let hop = 0; hop <= 4; hop += 1) {
      await assertSafeUrl(current);
      const response = await fetch(current, {
        ...init,
        signal: ctrl.signal,
        headers: {
          "User-Agent": UA,
          Accept: "text/html,application/xhtml+xml",
          ...(init?.headers ?? {}),
        },
        redirect: "manual",
      });
      if (response.status < 300 || response.status >= 400) return response;
      const location = response.headers.get("location");
      if (!location) return response;
      if (hop === 4) throw new Error("Too many redirects");
      current = new URL(location, current).toString();
    }
    throw new Error("Too many redirects");
  } finally {
    clearTimeout(t);
  }
}

// ---- Tiny HTML helpers (no DOM) ----------------------------------------

function decodeEntities(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function extractMeta(html: string, key: "property" | "name", val: string): string | null {
  const re = new RegExp(
    `<meta[^>]+${key}=["']${val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*content=["']([^"']+)["']`,
    "i",
  );
  const m = html.match(re);
  if (m) return decodeEntities(m[1]);
  // Reverse order: content before property
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]*${key}=["']${val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`,
    "i",
  );
  const m2 = html.match(re2);
  return m2 ? decodeEntities(m2[1]) : null;
}

function extractTitle(html: string): string | null {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return m ? decodeEntities(m[1]).trim() : null;
}

function extractJsonLd(html: string): any[] {
  const out: any[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (Array.isArray(parsed)) out.push(...parsed);
      else if (parsed["@graph"] && Array.isArray(parsed["@graph"])) out.push(...parsed["@graph"]);
      else out.push(parsed);
    } catch {
      /* skip malformed */
    }
  }
  return out;
}

function findProductSchema(blocks: any[]): any | null {
  for (const b of blocks) {
    const t = b?.["@type"];
    if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) return b;
  }
  return null;
}

function extractFirstImgs(html: string, baseUrl: string, max = 6): string[] {
  const urls: string[] = [];
  const re = /<img[^>]+src=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && urls.length < max) {
    try {
      const abs = new URL(m[1], baseUrl).toString();
      if (/^https?:/.test(abs) && !urls.includes(abs)) urls.push(abs);
    } catch {
      /* skip */
    }
  }
  return urls;
}

async function readPublicPageFallback(sourceUrl: string) {
  const readerUrl = `https://r.jina.ai/${sourceUrl}`;
  const response = await fetchWithTimeout(
    readerUrl,
    { headers: { Accept: "text/plain", "X-Return-Format": "markdown" } },
    22_000,
  );
  if (!response.ok) throw new Error(`Public reader returned ${response.status}`);
  const markdown = (await response.text()).slice(0, 250_000);
  return parsePublicReaderProduct(markdown);
}

async function readFirstPublicFallback(candidates: string[], attempts: ImportAttempt[]) {
  const reads = candidates.map(async (candidate) => {
    const value = await readPublicPageFallback(candidate);
    if (!value.title && !value.description && value.images.length === 0) {
      throw new Error("Reader returned no product fields");
    }
    return { candidate, value };
  });
  try {
    const found = await Promise.any(reads);
    attempts.push({
      stage: "public_reader",
      status: "success",
      detail: `Public product data recovered from ${new URL(found.candidate).hostname}.`,
    });
    return found.value;
  } catch {
    attempts.push({
      stage: "public_reader",
      status: "failed",
      detail: "Public readers returned no usable product data.",
    });
    return null;
  }
}

// ---- importProductFromUrl ----------------------------------------------

export async function extractProductImportPreview(url: string) {
  const result = {
    degraded: false as boolean,
    message: null as string | null,
    title: null as string | null,
    description: null as string | null,
    images: [] as string[],
    price_cents: null as number | null,
    currency: null as string | null,
    brand: null as string | null,
    product_type: null as string | null,
    gtin: null as string | null,
    mpn: null as string | null,
    source_url: url,
    provider: marketplaceProvider(url),
    attempts: [] as ImportAttempt[],
    recovery: [] as string[],
  };

  const candidates = importCandidates(url);
  result.attempts.push({
    stage: "normalize",
    status: "success",
    detail:
      candidates[0] === url
        ? "Source URL validated."
        : `Tracking removed and ${result.provider} product URL normalized.`,
  });

  let html = "";
  let directIssue: string | null = null;
  if (isInputItselfPrivate(url)) {
    directIssue = "That URL is private, local, or uses an unsupported scheme.";
    result.attempts.push({ stage: "direct", status: "failed", detail: directIssue });
  } else if (result.provider !== "generic") {
    directIssue = `${result.provider} commonly protects product pages from server crawlers.`;
    result.attempts.push({
      stage: "direct",
      status: "skipped",
      detail: "Skipped the slow direct request and used the public-reader path first.",
    });
  } else {
    try {
      const res = await fetchWithTimeout(candidates[0]);
      if (!res.ok) directIssue = `The source returned HTTP ${res.status}.`;
      else html = await res.text();
      result.attempts.push({
        stage: "direct",
        status: html ? "success" : "failed",
        detail: html ? "Public HTML fetched." : directIssue || "No HTML returned.",
      });
    } catch (e: any) {
      const sourceIsPrivate = e instanceof SsrfBlockedError && isInputItselfPrivate(url);
      directIssue = sourceIsPrivate
        ? "That URL is private or local and cannot be imported."
        : e?.name === "AbortError"
          ? "The source timed out."
          : "Direct fetch was unavailable from this hosting region.";
      result.attempts.push({ stage: "direct", status: "failed", detail: directIssue });
    }
  }

  if (!html) {
    const fallback = await readFirstPublicFallback(candidates, result.attempts);
    if (fallback) {
      result.title = fallback.title;
      result.description = fallback.description;
      result.images = fallback.images;
      result.price_cents = fallback.price_cents;
      result.currency = fallback.currency;
      if (result.title || result.description || result.images.length) {
        result.degraded = true;
        result.message =
          "Public product data recovered. Review price, photo rights, variants, shipping, and identifiers before saving the draft.";
        return result;
      }
    }
    result.degraded = true;
    result.recovery = [
      "Paste an Apify dataset JSON URL in the dataset importer.",
      "Upload real product photos and paste the supplier facts into the editor.",
      "Use a public supplier page that does not require login or CAPTCHA.",
    ];
    result.message = `${directIssue ?? "The source could not be read."} No product facts were invented. Choose one recovery path below.`;
    return result;
  }

  // 1. JSON-LD Product
  const product = findProductSchema(extractJsonLd(html));
  if (product) {
    if (typeof product.name === "string") result.title = product.name;
    if (typeof product.description === "string") result.description = product.description;
    const img = product.image;
    if (typeof img === "string") result.images.push(img);
    else if (Array.isArray(img))
      result.images.push(...img.filter((x: any) => typeof x === "string"));
    else if (img?.url) result.images.push(img.url);
    const brand = typeof product.brand === "string" ? product.brand : product.brand?.name;
    if (brand) result.brand = String(brand);
    if (typeof product.category === "string") result.product_type = product.category;
    const gtin =
      product.gtin14 || product.gtin13 || product.gtin12 || product.gtin8 || product.gtin;
    if (typeof gtin === "string" && /^\d{8,14}$/.test(gtin)) result.gtin = gtin;
    if (typeof product.mpn === "string" && product.mpn.trim()) result.mpn = product.mpn.trim();
    const offers = Array.isArray(product.offers) ? product.offers[0] : product.offers;
    if (offers) {
      const price = Number(offers.price ?? offers.lowPrice);
      if (Number.isFinite(price) && price > 0) result.price_cents = Math.round(price * 100);
      if (typeof offers.priceCurrency === "string") result.currency = offers.priceCurrency;
    }
  }

  // 2. OG / Twitter fallback
  if (!result.title) {
    result.title =
      extractMeta(html, "property", "og:title") ||
      extractMeta(html, "name", "twitter:title") ||
      extractTitle(html);
  }
  if (!result.description) {
    result.description =
      extractMeta(html, "property", "og:description") ||
      extractMeta(html, "name", "twitter:description") ||
      extractMeta(html, "name", "description");
  }
  if (result.images.length === 0) {
    const og =
      extractMeta(html, "property", "og:image") || extractMeta(html, "name", "twitter:image");
    if (og) result.images.push(og);
  }
  if (result.price_cents == null) {
    const p = extractMeta(html, "property", "product:price:amount");
    const c = extractMeta(html, "property", "product:price:currency");
    const n = p ? Number(p) : NaN;
    if (Number.isFinite(n) && n > 0) result.price_cents = Math.round(n * 100);
    if (c) result.currency = c;
  }

  // 3. Body <img> fallback
  if (result.images.length === 0) {
    result.images.push(...extractFirstImgs(html, url, 4));
  }

  // Absolutise + dedupe
  result.images = Array.from(
    new Set(
      result.images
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

  if (result.title) result.title = cleanImportedProductTitle(result.title).slice(0, 160);

  const hasSomething = !!(result.title || result.description || result.images.length);
  if (!hasSomething) {
    result.degraded = true;
    result.message = "Couldn't auto-import from this site — fill in manually.";
  }

  return result;
}

const ImportInput = z.object({ url: z.string().url() });

export const importProductFromUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ImportInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as any).userId);
    return extractProductImportPreview(data.url);
  });

// ---- rehostImageToStore -------------------------------------------------

const RehostInput = z.object({ url: z.string().url() });

const MAX_REHOST_BYTES = 8 * 1024 * 1024; // 8MB hard cap server-side

function extFromContentType(ct: string): string {
  const c = ct.toLowerCase();
  if (c.includes("webp")) return "webp";
  if (c.includes("png")) return "png";
  if (c.includes("gif")) return "gif";
  if (c.includes("svg")) return "svg";
  return "jpg";
}

export const rehostImageToStore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => RehostInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as any).userId);

    let buf: ArrayBuffer;
    let ext = "jpg";
    let contentType = "image/jpeg";
    try {
      await assertSafeUrl(data.url);
      const res = await fetchWithTimeout(data.url, { headers: { Accept: "image/*" } });
      if (!res.ok) throw new Error(`Source returned ${res.status}`);
      contentType = res.headers.get("content-type") || "image/jpeg";
      if (!contentType.startsWith("image/")) throw new Error("Not an image");
      ext = extFromContentType(contentType);
      const len = Number(res.headers.get("content-length") || "0");
      if (len > MAX_REHOST_BYTES) throw new Error("Image too large to rehost");
      buf = await res.arrayBuffer();
      if (buf.byteLength > MAX_REHOST_BYTES) throw new Error("Image too large to rehost");
    } catch (e: any) {
      if (e instanceof SsrfBlockedError) {
        throw new Error("That image URL points to a private/internal address and was blocked.");
      }
      throw new Error(
        e?.name === "AbortError"
          ? "Source image timed out"
          : `Couldn't fetch source image: ${e?.message ?? "unknown"}`,
      );
    }

    const path = `products/imported-${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabaseAdmin.storage
      .from("store-assets")
      .upload(path, new Uint8Array(buf), { contentType, upsert: false });
    if (upErr) throw new Error(upErr.message);
    const { data: pub } = supabaseAdmin.storage.from("store-assets").getPublicUrl(path);
    return { publicUrl: pub.publicUrl, path, bytes: buf.byteLength };
  });

// ---- polishProductCopy --------------------------------------------------

const PolishInput = z.object({
  title: z.string().max(400).optional().default(""),
  description: z.string().max(8000).optional().default(""),
  brand: z.string().max(200).optional().default(""),
});

const PolishOutput = z.object({
  title: z.string().min(1).max(120),
  description: z.string().min(1).max(1200),
  seo_title: z.string().max(60),
  seo_description: z.string().max(160),
  benefits: z.array(z.string().min(1).max(40)).max(6),
});

export const polishProductCopy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => PolishInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as any).userId);
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");

    const system =
      "You are the ILWIR Store copywriter. ILWIR is a premium sportswear brand serving a Muslim sports community. " +
      "Voice: confident, sporty, community-minded, values-aware — never preachy. " +
      "Pillars: Iman · Leadership · Workrate · Ikhlas · Respect. " +
      'House lines you may channel (don\'t quote verbatim every time): "No Ego. Just ILWIR.", "Built on Iman. Driven by Purpose.". ' +
      "Rewrite imported supplier copy into clean, branded ILWIR product copy. " +
      "Strip supplier brand names, marketplace boilerplate, shipping/return language, and hype. " +
      "No emojis, no ALL CAPS, no markdown, no religious quoting unless the product is faith-specific. " +
      "Output STRICT JSON only — no prose, no code fences.";

    const user = [
      `Imported title: ${data.title || "(empty)"}`,
      `Imported brand: ${data.brand || "(unknown)"}`,
      `Imported description:`,
      data.description || "(empty)",
      ``,
      `Return JSON of this shape:`,
      `{`,
      `  "title": string,            // ≤80 chars, product-first, no brand spam`,
      `  "description": string,      // 60-180 words, 2-3 short paragraphs, no markdown`,
      `  "seo_title": string,        // ≤60 chars`,
      `  "seo_description": string,  // ≤155 chars`,
      `  "benefits": string[]        // 3-5 short benefit chips (e.g. "Lightweight", "Breathable")`,
      `}`,
    ].join("\n");

    let res: Response;
    try {
      res = await fetchWithTimeout(
        "https://ai.gateway.lovable.dev/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/gemini-2.5-flash",
            // Cost guard: rewritten product copy. Unbounded output was the default
            // on every AI call in the app, so a runaway generation billed
            // for tokens nobody reads.
            max_tokens: 3000,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            response_format: { type: "json_object" },
            temperature: 0.6,
          }),
        },
        15000,
      );
    } catch (e: any) {
      throw new Error(
        e?.name === "AbortError" ? "AI took too long — try again" : "AI gateway unreachable",
      );
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      if (res.status === 429) throw new Error("AI rate limit — try again in a moment");
      if (res.status === 402) throw new Error("AI credits exhausted — top up workspace credits");
      throw new Error(`AI gateway error ${res.status}: ${txt.slice(0, 200)}`);
    }
    const json = await res.json();
    const raw = json?.choices?.[0]?.message?.content;
    if (!raw) throw new Error("AI returned empty response");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("AI returned non-JSON content");
    }
    return PolishOutput.parse(parsed);
  });

// ---- importProductsFromApify -------------------------------------------
// Fetches an Apify dataset JSON (Shopee/Lazada/AliExpress/Amazon/any actor)
// and tolerantly maps items into a normalized shape the admin can checklist
// and import as drafts. Pure read — no rehost / no DB write here.

const ApifyInput = z.object({
  url: z.string().url(),
  limit: z.number().int().min(1).max(200).optional().default(60),
});

function pickStr(o: any, keys: string[]): string | null {
  for (const k of keys) {
    const v = k.split(".").reduce((a, p) => (a == null ? a : a[p]), o);
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return null;
}
function pickNum(o: any, keys: string[]): number | null {
  for (const k of keys) {
    const v = k.split(".").reduce((a, p) => (a == null ? a : a[p]), o);
    const n = typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : Number(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}
function pickImgs(o: any): string[] {
  const out: string[] = [];
  const push = (v: any) => {
    if (!v) return;
    if (typeof v === "string") out.push(v);
    else if (typeof v === "object") {
      if (typeof v.url === "string") out.push(v.url);
      else if (typeof v.src === "string") out.push(v.src);
      else if (typeof v.image === "string") out.push(v.image);
    }
  };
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
  ]) {
    const v = o?.[k];
    if (Array.isArray(v)) v.forEach(push);
    else push(v);
  }
  return Array.from(new Set(out.filter((s) => /^https?:/i.test(s)))).slice(0, 10);
}

function normalizeApifyItem(raw: any, idx: number) {
  const title =
    pickStr(raw, ["title", "name", "productName", "product_title", "product.name", "data.title"]) ??
    `Untitled #${idx + 1}`;
  const description = pickStr(raw, [
    "description",
    "productDescription",
    "descriptionHtml",
    "details",
    "longDescription",
    "summary",
  ]);
  const priceUnit = pickNum(raw, [
    "price",
    "priceValue",
    "price.amount",
    "price.value",
    "currentPrice",
    "salePrice",
    "offers.price",
    "offers.lowPrice",
    "pricing.current",
    "minPrice",
  ]);
  const currency =
    pickStr(raw, [
      "currency",
      "currencyCode",
      "price.currency",
      "priceCurrency",
      "offers.priceCurrency",
    ]) ?? "MYR";
  const brand = pickStr(raw, ["brand", "brand.name", "manufacturer", "shop.name", "seller.name"]);
  const sourceUrl = pickStr(raw, ["url", "productUrl", "link", "source_url", "permalink"]);
  return {
    title,
    description: description ?? null,
    price_cents: priceUnit != null ? Math.round(priceUnit * 100) : null,
    currency,
    brand,
    source_url: sourceUrl,
    images: pickImgs(raw),
  };
}

export const importProductsFromApify = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ApifyInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as any).userId);

    let res: Response;
    try {
      await assertSafeUrl(data.url);
      res = await fetchWithTimeout(data.url, { headers: { Accept: "application/json" } }, 12000);
    } catch (e: any) {
      if (e instanceof SsrfBlockedError) {
        throw new Error("That dataset URL points to a private/internal address and was blocked.");
      }
      throw new Error(
        e?.name === "AbortError" ? "Apify dataset timed out" : "Couldn't reach Apify dataset",
      );
    }
    if (!res.ok) throw new Error(`Apify dataset returned ${res.status}`);

    let json: any;
    try {
      json = await res.json();
    } catch {
      throw new Error("Apify dataset is not valid JSON");
    }
    const arr: any[] = Array.isArray(json)
      ? json
      : Array.isArray(json?.items)
        ? json.items
        : Array.isArray(json?.data)
          ? json.data
          : [];
    if (arr.length === 0) {
      return { items: [], count: 0, message: "Dataset has no items" };
    }
    const items = arr.slice(0, data.limit).map(normalizeApifyItem);
    return { items, count: items.length, message: null as string | null };
  });

// ---- generateProductContent ---------------------------------------------
// Admin-gated AI drafts for SEO title/description/keywords, per-product FAQ,
// and ILWIR pillar copy grounded on the product's real title/description/
// benefits + the canonical brand voice. Draft only — the admin edits and
// saves via upsertProduct. Never auto-published.

const GenContentInput = z.object({
  title: z.string().min(1).max(400),
  description: z.string().max(8000).optional().default(""),
  benefits: z.array(z.string().max(80)).max(12).optional().default([]),
});

const PILLAR_KEYS = ["iman", "leadership", "workrate", "ikhlas", "respect"] as const;

const GenContentOutput = z.object({
  seo_title: z.string().min(1).max(60),
  seo_description: z.string().min(1).max(160),
  keywords: z.array(z.string().min(1).max(40)).min(3).max(12),
  faq: z
    .array(z.object({ q: z.string().min(4).max(200), a: z.string().min(10).max(600) }))
    .min(3)
    .max(6),
  pillars: z.object({
    iman: z.string().min(10).max(300),
    leadership: z.string().min(10).max(300),
    workrate: z.string().min(10).max(300),
    ikhlas: z.string().min(10).max(300),
    respect: z.string().min(10).max(300),
  }),
});

export const generateProductContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => GenContentInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as any).userId);
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");

    const system = [
      "You are the ILWIR Store SEO copywriter. ILWIR is a premium sportswear brand for a Muslim sports community.",
      "Voice: confident, sporty, community-minded, values-aware — never preachy.",
      "The 5 CANONICAL ILWIR pillars are exactly: Iman, Leadership, Workrate, Ikhlas, Respect.",
      "Do NOT use 'Brotherhood' or 'Excellence' — those are OFF-BRAND and must be reconciled to the canonical five.",
      "You MUST ground EVERY field in this specific product's real title, description, and benefits so that the copy reads uniquely for THIS item — never templated boilerplate that could apply to any other product. E-E-A-T: prove first-hand experience with product-specific detail (fabric, cut, use-case, sport).",
      "No emojis, no ALL CAPS, no markdown, no religious quoting unless the product is faith-specific.",
      "Output STRICT JSON only — no prose, no code fences.",
    ].join(" ");

    const user = [
      `Product title: ${data.title}`,
      `Product description: ${data.description || "(none)"}`,
      `Benefit chips: ${data.benefits.length ? data.benefits.join(", ") : "(none)"}`,
      ``,
      `Return JSON of EXACTLY this shape:`,
      `{`,
      `  "seo_title": string,        // ≤60 chars, includes product-specific keyword, ends with " — ILWIR" if room`,
      `  "seo_description": string,  // ≤155 chars, benefit-led, mentions a product-specific detail`,
      `  "keywords": string[],       // 5-10 buyer-intent keywords grounded in the product`,
      `  "faq": [{"q":string,"a":string}],  // 3-6 buyer questions specific to THIS product (fit, care, sport fit-for-purpose, sizing, materials)`,
      `  "pillars": {`,
      `    "iman":       string,   // 1-2 sentences — how using THIS product connects to intention/worship in sport`,
      `    "leadership": string,   // 1-2 sentences — how THIS product equips the player others follow`,
      `    "workrate":   string,   // 1-2 sentences — how THIS product supports relentless effort/training`,
      `    "ikhlas":     string,   // 1-2 sentences — sincerity: using THIS product without ego/showmanship`,
      `    "respect":    string    // 1-2 sentences — respecting teammates/opponents/venue while wearing/using THIS product`,
      `  }`,
      `}`,
    ].join("\n");

    let res: Response;
    try {
      res = await fetchWithTimeout(
        "https://ai.gateway.lovable.dev/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/gemini-2.5-flash",
            // Cost guard: rewritten product copy. Unbounded output was the default
            // on every AI call in the app, so a runaway generation billed
            // for tokens nobody reads.
            max_tokens: 3000,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            response_format: { type: "json_object" },
            temperature: 0.55,
          }),
        },
        20000,
      );
    } catch (e: any) {
      throw new Error(
        e?.name === "AbortError" ? "AI took too long — try again" : "AI gateway unreachable",
      );
    }

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      if (res.status === 429) throw new Error("AI rate limit — try again in a moment");
      if (res.status === 402) throw new Error("AI credits exhausted — top up workspace credits");
      throw new Error(`AI gateway error ${res.status}: ${txt.slice(0, 200)}`);
    }
    const json = await res.json();
    const raw = json?.choices?.[0]?.message?.content;
    if (!raw) throw new Error("AI returned empty response");
    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("AI returned non-JSON content");
    }
    // Ensure pillars object has all 5 canonical keys (fill missing with empty
    // string so the admin can review/complete — never auto-publish).
    if (parsed?.pillars && typeof parsed.pillars === "object") {
      for (const k of PILLAR_KEYS) {
        if (typeof parsed.pillars[k] !== "string") parsed.pillars[k] = "";
      }
    }
    return GenContentOutput.parse(parsed);
  });

// ---- saveImportDraft / importUrlToDraft -----------------------------------
// The reusable URL → ADMIN DRAFT code path.
//
// One function inserts the draft; both the admin Import tab and any later
// connector call ("Add this product: <URL>") flow through it, so there is
// exactly one place that decides what an import may write. Order of
// operations is the automation rule made concrete:
//
//   1. scrape + normalize (pure, no writes),
//   2. INSERT the draft row with is_active = false (authoritative, audited),
//   3. NOTHING after step 2 can unwrite step 1: image rehosting and AI polish
//      run afterwards through their own fns, and their failure leaves the
//      draft standing with its publish blockers intact.
//
// Imports NEVER publish, charge, or push channel feeds. Publication stays an
// explicit owner/admin action through upsertProduct + Deploy live.

async function auditImportDraft(args: {
  userId: string;
  action: string;
  targetId: string | null;
  after: unknown;
}) {
  try {
    const { writeAdminAudit } = await import("@/lib/admin-audit.server");
    await writeAdminAudit({
      actorUserId: args.userId,
      action: args.action,
      targetTable: "products",
      targetId: args.targetId,
      after: args.after,
    });
  } catch (e) {
    console.warn("[product-import.audit] failed", e);
  }
}

function draftSlugSuffix(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 8);
}

async function insertImportDraft(
  userId: string,
  normalized: NormalizedImport,
): Promise<{ id: string; slug: string; title: string }> {
  // Fail closed BEFORE the write: a row our own product contract rejects
  // must never reach the table.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const row = buildImportDraftRow(normalized, draftSlugSuffix());
    const parsed = productSchema.parse(row);
    // validation_intent is a request-scoped instruction, not a column — the
    // insert type rejects it (same destructure as upsertProduct).
    const { validation_intent: _intent, ...productData } = parsed;
    const { data, error } = await supabaseAdmin
      .from("products")
      .insert({ ...productData, is_active: false, status: "draft", catalog_visible: false })
      .select("id, slug, title")
      .single();
    if (!error && data) return data as { id: string; slug: string; title: string };
    // Slug collision under concurrency: fresh suffix, try again. Any other
    // error is honest and immediate — never retried into a duplicate.
    if (error?.code !== "23505") throw new Error(error?.message ?? "Draft insert failed");
  }
  throw new Error("Draft slug collided repeatedly — try again.");
}

const SaveImportDraftInput = z.object({
  url: z.string().url(),
  title: z.string().min(1).max(200),
  description: z.string().max(5000).nullable().optional(),
  supplierPriceCents: z.number().int().min(0).nullable().optional(),
  currency: z.string().max(12).nullable().optional(),
  images: z.array(z.string().url()).max(8).optional().default([]),
  brandClaim: z.string().max(120).nullable().optional(),
  productType: z.string().max(120).nullable().optional(),
  gtin: z.string().max(20).nullable().optional(),
  mpn: z.string().max(120).nullable().optional(),
});

/**
 * Persist an already-reviewed normalized payload as an ADMIN DRAFT.
 * The Import tab calls this after the operator reviews the preview; a
 * connector calls `importUrlToDraft` below, which normalizes first and lands
 * here through the same insert.
 */
export const saveImportDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => SaveImportDraftInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertStoreStaff(userId);
    const normalized = normalizeImportedProduct({
      url: data.url,
      title: data.title,
      description: data.description ?? null,
      images: data.images ?? [],
      price_cents: data.supplierPriceCents ?? null,
      currency: data.currency ?? null,
      brand: data.brandClaim ?? null,
      product_type: data.productType ?? null,
      gtin: data.gtin ?? null,
      mpn: data.mpn ?? null,
    });
    const draft = await insertImportDraft(userId, normalized);
    await auditImportDraft({
      userId,
      action: "store.import_draft",
      targetId: draft.id,
      after: { slug: draft.slug, source_url: data.url },
    });
    return { ...draft, publishBlockers: normalized.publishBlockers };
  });

export const importUrlToDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ImportInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertStoreStaff(userId);
    const preview = await extractProductImportPreview(data.url);
    // AC1: fail closed with recovery paths — never a half-written product and
    // never invented fields to fill the silence.
    if (!preview.title && !preview.description && preview.images.length === 0) {
      return {
        ok: false as const,
        message: preview.message ?? "The source could not be read. No product facts were invented.",
        recovery: preview.recovery,
      };
    }
    const normalized = normalizeImportedProduct({
      url: data.url,
      title: preview.title,
      description: preview.description,
      images: preview.images,
      price_cents: preview.price_cents,
      currency: preview.currency,
      brand: preview.brand,
      product_type: preview.product_type,
      gtin: preview.gtin,
      mpn: preview.mpn,
    });
    const draft = await insertImportDraft(userId, normalized);
    await auditImportDraft({
      userId,
      action: "store.import_draft",
      targetId: draft.id,
      after: { slug: draft.slug, source_url: data.url, provider: normalized.provider },
    });
    return {
      ok: true as const,
      draft,
      normalized,
      warnings: preview.degraded && preview.message ? [preview.message] : [],
    };
  });
