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
import { fetchBoundedImport, validateImportSourceUrls, ImportSafetyError, type ImportFetchPolicy } from "@/lib/import-fetch-safety";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
// SSRF guard lives under src/server/ so its `node:*` imports are stripped
// from the client bundle. Load lazily inside handlers.
async function assertSafeUrl(url: string): Promise<void> {
  const mod = await import("@/lib/ssrf-guard.server");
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
import { normalizeImportedProduct, type NormalizedImport } from "@/lib/product-import-normalize";
import {
  detectSourceProvider,
  emptyCanonical,
  hasProductTruth,
  isProtectedMarketplace,
  scoreConfidence,
  type CanonicalProduct,
  type ImportAttempt,
  type RecoveryAction,
} from "@/lib/product-source-types";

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

type MarketplaceProvider =
  | "aliexpress"
  | "shopee"
  | "amazon"
  | "tiktok"
  | "pinduoduo"
  | "temu"
  | "generic";
// ImportAttempt now lives in product-source-types.ts (shared with the UI + MCP).

function marketplaceProvider(urlStr: string): MarketplaceProvider {
  const detected = detectSourceProvider(urlStr);
  if (detected === "pinduoduo" || detected === "temu") return detected;
  const host = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, "");
  if (host.includes("aliexpress.")) return "aliexpress";
  // Spec 017: every Shopee storefront (shopee.com.my, .sg, .co.id, .ph …).
  if (/(^|\.)shopee\.[a-z.]+$/.test(host)) return "shopee";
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

  // Preserve product-identity query parameters (goods_id) for Pinduoduo / Temu.
  // Legacy marketplaces keep their existing tracking-parameter normalization.
  if (provider !== "generic" && provider !== "pinduoduo" && provider !== "temu") source.search = "";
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

export async function fetchWithTimeout(url: string, init?: RequestInit, ms = FETCH_TIMEOUT_MS, policy?: ImportFetchPolicy) {
  return fetchBoundedImport(url, init, ms, assertSafeUrl, globalThis.fetch, policy);
}

// ---- Source-aware extraction -------------------------------------------
// HTML/JSON-LD parsing lives in product-import-html.ts and the extractors in
// product-source-adapters.server.ts, so the admin path, the MCP tools and the
// tests all read a source through exactly one implementation.

export type ProductImportPreview = {
  degraded: boolean;
  message: string | null;
  title: string | null;
  description: string | null;
  images: string[];
  price_cents: number | null;
  currency: string | null;
  brand: string | null;
  product_type: string | null;
  gtin: string | null;
  mpn: string | null;
  source_url: string;
  provider: ReturnType<typeof marketplaceProvider>;
  attempts: ImportAttempt[];
  recovery: RecoveryAction[];
  canonical: CanonicalProduct;
};

function previewFromCanonical(
  canonical: CanonicalProduct,
  attempts: ImportAttempt[],
  url: string,
): ProductImportPreview {
  const title = canonical.title ? cleanImportedProductTitle(canonical.title).slice(0, 160) : null;
  return {
    degraded: canonical.confidence < 0.6 || canonical.extractor === "shopify_ajax",
    message: null,
    title,
    description: canonical.description,
    images: canonical.images,
    price_cents: canonical.supplier_price_cents,
    currency: canonical.currency,
    brand: canonical.brand_claim,
    product_type: canonical.product_type,
    gtin: canonical.gtin,
    mpn: canonical.mpn,
    source_url: url,
    provider: marketplaceProvider(url),
    attempts,
    recovery: [],
    canonical: { ...canonical, title },
  };
}

export async function extractProductImportPreview(
  url: string,
  opts: { preferredExtractor?: string | null } = {},
): Promise<ProductImportPreview> {
  const provider = detectSourceProvider(url);
  const attempts: ImportAttempt[] = [];
  const candidates = importCandidates(url);
  const target = candidates[0] ?? url;

  attempts.push({
    stage: "detect",
    status: "success",
    detail:
      provider === "generic"
        ? "Detected a standard public product page."
        : `Detected a ${provider} listing${isProtectedMarketplace(provider) ? " (protected marketplace)" : ""}.`,
  });
  attempts.push({
    stage: "normalize",
    status: "success",
    detail:
      target === url ? "Source link validated." : "Tracking parameters removed from the link.",
  });

  if (isInputItselfPrivate(url)) {
    attempts.push({
      stage: "detect",
      status: "failed",
      detail: "That link is private, local, or uses an unsupported scheme.",
    });
    return failedPreview(url, attempts, "That link is private or local, so it can't be imported.");
  }

  // Validate the user-supplied origin before the URL can be sent to a public
  // reader, a configured extraction actor, or any other provider.
  try {
    await validateImportSourceUrls(url, target, assertSafeUrl);
  } catch (error) {
    attempts.push({ stage: "detect", status: "failed", detail: isSsrfBlockedError(error)
      ? "Source address failed the safety check." : "Source address could not be verified." });
    return { ...failedPreview(url, attempts, "The source address could not be safely verified. No extraction was attempted."), recovery: ["upload_images", "enter_manually"] };
  }

  const { adaptersForUrl } = await import("@/lib/product-source-adapters.server");
  let ordered = adaptersForUrl(target);
  // Firecrawl incurs external provider usage. Only add it for a deliberate
  // staff/MCP retry, never to every URL preview automatically.
  if (opts.preferredExtractor === "firecrawl_product") {
    const { firecrawlProductAdapter } = await import("@/lib/firecrawl-product-adapter.server");
    ordered = [firecrawlProductAdapter, ...ordered];
  }
  if (opts.preferredExtractor) {
    const preferred = ordered.filter((a) => a.extractor === opts.preferredExtractor);
    ordered = [...preferred, ...ordered.filter((a) => a.extractor !== opts.preferredExtractor)];
  }

  const ctx = { fetchSafe: fetchWithTimeout };
  for (const adapter of ordered) {
    if (!adapter.canHandle(target)) {
      attempts.push({
        stage:
          adapter.extractor === "shopify_ajax"
            ? "shopify_ajax"
            : adapter.extractor === "firecrawl_product"
            ? "firecrawl_product"
            : adapter.extractor === "apify_actor"
              ? "apify_actor"
              : "direct",
        status: "skipped",
        detail: "Not available for this source.",
      });
      continue;
    }
    try {
      const canonical = await adapter.extract(target, ctx);
      canonical.confidence = scoreConfidence(canonical);
      attempts.push({
        stage:
          adapter.extractor === "shopify_ajax"
            ? "shopify_ajax"
            : adapter.extractor === "firecrawl_product"
            ? "firecrawl_product"
            : adapter.extractor === "apify_actor"
              ? "apify_actor"
              : adapter.extractor === "public_reader"
                ? "public_reader"
                : "direct",
        status: "success",
        detail: `Read ${canonical.title ? "the product page" : "partial product data"}.`,
      });
      attempts.push({
        stage: "variants",
        status: canonical.variants.length > 0 ? "success" : "skipped",
        detail:
          canonical.variants.length > 0
            ? `${canonical.variants.length} variation(s) read from the source.`
            : "The source did not expose variations.",
      });
      const preview = previewFromCanonical(canonical, attempts, url);
      if (preview.degraded) {
        preview.message =
          canonical.extractor === "shopify_ajax"
            ? "Shopify Ajax product facts recovered. Presentment currency and prices, stock quantities, media rights and any omitted variants require review."
            : "Partial product data recovered. Review price, photo rights, stock and identifiers before saving.";
        preview.recovery = [
          "retry_browser_import",
          "retry_firecrawl_import",
          "upload_images",
          "enter_manually",
        ];
      }
      return preview;
    } catch (e: any) {
      const isPrivate = e instanceof SsrfBlockedError || e instanceof ImportSafetyError;
      attempts.push({
        stage:
          adapter.extractor === "shopify_ajax"
            ? "shopify_ajax"
            : adapter.extractor === "firecrawl_product"
            ? "firecrawl_product"
            : adapter.extractor === "apify_actor"
              ? "apify_actor"
              : adapter.extractor === "public_reader"
                ? "public_reader"
                : "direct",
        status: "failed",
        // Spec 017 D-016: say what the guard actually refused (DNS failure,
        // private address, bad scheme) instead of always "private address".
        detail: isPrivate
          ? "Blocked for safety: source address or redirect could not be verified."
          : e?.name === "AbortError"
            ? "The source timed out."
            : String(e?.message ?? "Extraction failed.").slice(0, 240),
      });
      if (isPrivate) {
        return { ...failedPreview(url, attempts, "Source safety verification failed. No further extraction was attempted."), recovery: ["upload_images", "enter_manually"] };
      }
    }
  }

  return failedPreview(
    url,
    attempts,
    "We couldn't safely read this marketplace listing. Nothing was guessed or saved.",
  );
}

function failedPreview(
  url: string,
  attempts: ImportAttempt[],
  message: string,
): ProductImportPreview {
  const canonical = emptyCanonical(url, detectSourceProvider(url));
  return {
    ...previewFromCanonical(canonical, attempts, url),
    degraded: true,
    message,
    recovery: [
      "retry_browser_import",
      "retry_firecrawl_import",
      "upload_images",
      "import_dataset_advanced",
      "enter_manually",
    ],
  };
}

const ImportInput = z.object({
  url: z.string().url(),
  requestId: z.string().uuid().optional(),
  // Lets the admin "Retry with browser import" force the marketplace extractor.
  preferredExtractor: z
    .enum(["direct_html", "public_reader", "apify_actor", "firecrawl_product"])
    .optional(),
});

export const importProductFromUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ImportInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertStoreStaff(userId);
    if (!data.requestId) {
      return extractProductImportPreview(data.url, {
        preferredExtractor: data.preferredExtractor ?? null,
      });
    }
    const jobs = await import("@/lib/store-import-jobs.server");
    if (!jobs.importJobLedgerEnabled()) {
      // Expand/contract rollout: old preview remains available before Agent 5
      // installs the reviewed ledger migration and enables its feature flag.
      return extractProductImportPreview(data.url, {
        preferredExtractor: data.preferredExtractor ?? null,
      });
    }
    const { safeImportJobUrl } = await import("@/lib/store-import-job-policy");
    const safeUrl = safeImportJobUrl(data.url);
    await assertSafeUrl(safeUrl);
    const ticket = await jobs.beginImportJob({
      requestId: data.requestId, userId, sourceKind: "url",
      sourceUrl: safeUrl, preferredExtractor: data.preferredExtractor ?? null,
    });
    if (!ticket.claimed) {
      return failedPreview(safeUrl, [], ticket.state === "completed"
        ? "This request already produced a private draft. Open Products; no duplicate was made."
        : ticket.state === "retry_wait"
          ? "Retry is delayed for safety. Try again after the recorded next retry time."
          : ticket.state === "running"
            ? "This import is already running. No duplicate provider request was sent."
            : "This import reached its bounded retry limit. Create a new reviewed import.");
    }
    try {
      const preview = await extractProductImportPreview(safeUrl, {
        preferredExtractor: data.preferredExtractor ?? null,
      });
      const found = !!preview.title || !!preview.description || preview.images.length > 0;
      await jobs.finishImportJob({
        requestId: data.requestId, userId, attemptNumber: ticket.attemptNumber,
        outcome: found ? "preview_ready" : "failed",
        attempts: preview.attempts, error: found ? undefined : "NO_PRODUCT_FACTS",
      });
      return preview;
    } catch (error) {
      await jobs.finishImportJob({
        requestId: data.requestId, userId, attemptNumber: ticket.attemptNumber,
        outcome: "failed", error,
      });
      throw error;
    }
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
      // The Content-Type header is whatever the remote host says. Read the type
      // from the bytes instead, and store nothing that is not a real raster image.
      const b = new Uint8Array(buf.slice(0, 12));
      const sniffed =
        b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
          ? { mime: "image/jpeg", ext: "jpg" }
          : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
            ? { mime: "image/png", ext: "png" }
            : b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45
              ? { mime: "image/webp", ext: "webp" }
              : b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46
                ? { mime: "image/gif", ext: "gif" }
                : null;
      if (!sniffed) throw new Error("Not a PNG, JPEG, WebP or GIF image");
      contentType = sniffed.mime;
      ext = sniffed.ext;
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

// The model occasionally overshoots length limits. Clamp instead of failing
// the whole polish call — the admin still reviews every field before saving.
const clamped = (max: number) =>
  z
    .string()
    .transform((s) => s.trim().slice(0, max))
    .pipe(z.string().max(max));

const PolishOutput = z.object({
  title: clamped(120).pipe(z.string().min(1)),
  description: clamped(1200).pipe(z.string().min(1)),
  seo_title: clamped(60),
  seo_description: clamped(160),
  benefits: z.array(clamped(40)).transform((arr) => arr.filter((s) => s.length > 0).slice(0, 6)),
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

export function normalizeApifyItem(raw: any) {
  // Preserve missing source facts. The bulk importer must not manufacture a
  // title that later looks like an extracted product fact.
  const title = pickStr(raw, [
    "title",
    "name",
    "productName",
    "product_title",
    "product.name",
    "data.title",
  ]);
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
  // Preserve only explicitly supplied supplier variation facts. They become
  // untrusted claims in private draft variants, NEVER available stock/prices.
  const rawVariants = Array.isArray(raw?.variants)
    ? raw.variants
    : Array.isArray(raw?.skus)
      ? raw.skus
      : [];
  const variants = rawVariants.slice(0, 50).flatMap((value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];
    const v = value as Record<string, unknown>;
    const amount = pickNum(v, ["price", "price.amount", "priceValue"]);
    const stock = pickNum(v, ["stock", "quantity", "availableQuantity"]);
    const optionSource = v.options;
    const raw_options: Record<string, string> = {};
    if (optionSource && typeof optionSource === "object" && !Array.isArray(optionSource)) {
      for (const [key, val] of Object.entries(optionSource)) {
        if (Object.keys(raw_options).length >= 16) break;
        if (key.length <= 60 && typeof val === "string" && val.length <= 120)
          raw_options[key] = val;
      }
    }
    return [
      {
        size: pickStr(v, ["size", "options.Size", "variantSize"]),
        color: pickStr(v, ["color", "colour", "options.Color", "variantColor"]),
        sku: pickStr(v, ["sku", "sellerSku", "seller_sku"]),
        price_cents:
          amount != null && Number.isFinite(amount) && amount >= 0
            ? Math.round(amount * 100)
            : null,
        stock: stock != null && Number.isSafeInteger(stock) && stock >= 0 ? stock : null,
        gtin: pickStr(v, ["gtin", "barcode", "ean"]),
        mpn: pickStr(v, ["mpn", "model"]),
        raw_options,
        source_variant_id: pickStr(v, ["id", "variantId", "variant_id"]),
      },
    ];
  });
  return {
    title,
    description: description ?? null,
    price_cents: priceUnit != null ? Math.round(priceUnit * 100) : null,
    currency,
    brand,
    source_url: sourceUrl,
    images: pickImgs(raw),
    variants,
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

async function insertImportDraft(
  userId: string,
  normalized: NormalizedImport,
  requestId: string,
): Promise<{ id: string; slug: string; title: string }> {
  const { persistImportDraft } = await import("@/lib/import-draft.server");
  return persistImportDraft(supabaseAdmin, userId, requestId, normalized);
}

const SaveImportDraftInput = z
  .object({
    requestId: z.string().uuid(),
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
    // Reviewed variation facts from the preview. Optional: a source that proved
    // no variations must not be forced to invent one.
    variants: z
      .array(
        z.object({
          size: z.string().max(60).nullable().default(null),
          color: z.string().max(60).nullable().default(null),
          sku: z.string().max(80).nullable().default(null),
          price_cents: z.number().int().min(0).nullable().default(null),
          stock: z.number().int().min(0).nullable().default(null),
          gtin: z.string().max(20).nullable().default(null),
          mpn: z.string().max(120).nullable().default(null),
          raw_options: z.record(z.string()).optional().default({}),
          source_variant_id: z.string().max(120).nullable().default(null),
        }),
      )
      .max(60)
      .optional()
      .default([]),
    sourceProductId: z.string().max(120).nullable().optional(),
    confidence: z.number().min(0).max(1).nullable().optional(),
    extractor: z.string().max(40).nullable().optional(),
    extractionWarnings: z.array(z.string().max(240)).max(30).optional().default([]),
    stockSignal: z.enum(["in_stock", "out_of_stock"]).nullable().optional(),
    shippingFacts: z.record(z.union([z.string().max(200), z.number().finite()])).nullable().optional(),
  })
  .superRefine((data, context) => {
    const seen = new Map<string, number>();
    data.variants.forEach((variant, index) => {
      const key = variant.sku?.trim().toLowerCase();
      if (!key) return;
      const previous = seen.get(key);
      if (previous != null) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["variants", index, "sku"],
          message: `Duplicate source SKU also appears at variants[${previous}].sku.`,
        });
      } else seen.set(key, index);
    });
  });

/**
 * Persist an already-reviewed normalized payload as an ADMIN DRAFT.
 * The Import tab calls this after the operator reviews the preview; a
 * connector calls `importUrlToDraft` below, which normalizes first and lands
 * here through the same insert.
 */
/**
 * A10 staff-only durable history of COMMITTED imported drafts. Failed
 * extractor attempts are not represented here until a separate reviewed
 * jobs ledger lands; don't label them as saved imports.
 */
/**
 * A10 durable staff import jobs: persisted attempts, safe classified errors,
 * backoff and source provenance. Requires Agent 5's reviewed SQL/feature flag.
 * This is separate from committed-product history; it includes failed requests.
 */
export const listRecentImportJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ limit: z.number().int().min(1).max(50).default(25) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as any).userId as string);
    const jobs = await import("@/lib/store-import-jobs.server");
    if (!jobs.importJobLedgerEnabled()) {
      return { enabled: false as const, entries: [], historyType: "import_attempt_jobs" as const };
    }
    return { enabled: true as const, entries: await jobs.listImportJobsForStaff(data.limit),
      historyType: "import_attempt_jobs" as const };
  });

export const retryRecordedImportJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertStoreStaff(userId);
    const jobs = await import("@/lib/store-import-jobs.server");
    if (!jobs.importJobLedgerEnabled()) throw new Error("IMPORT_JOB_LEDGER_NOT_ENABLED");
    const result = await supabaseAdmin.from("store_import_jobs" as never)
      .select("actor_id,source_kind,source_url,extractor,state")
      .eq("request_id" as never, data.requestId).maybeSingle();
    if (result.error || !result.data) throw new Error("IMPORT_JOB_NOT_FOUND");
    const job: any = result.data;
    if (job.actor_id !== userId) throw new Error("IMPORT_JOB_NOT_OWNED");
    if (job.source_kind !== "url" || typeof job.source_url !== "string") {
      throw new Error("IMPORT_JOB_SOURCE_NOT_RETRIABLE");
    }
    return processImportUrlDraftJob({
      userId, url: job.source_url, requestId: data.requestId,
      preferredExtractor: job.extractor,
    });
  });

export const listRecentImportDraftHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ limit: z.number().int().min(1).max(50).default(20) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as any).userId as string);
    const { summarizeImportDraftHistory } = await import("@/lib/store-import-history");
    const result = await supabaseAdmin.from("products")
      .select("id,title,slug,status,is_active,created_at,updated_at,metadata")
      .contains("metadata", { import_request: { version: 1 } })
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (result.error) throw new Error("Import draft history could not be loaded. Retry.");
    return {
      entries: summarizeImportDraftHistory((result.data ?? []) as any[]),
      limit: data.limit,
      // This is a bounded list, not a complete extraction-job counter.
      historyType: "committed_import_drafts" as const,
    };
  });

export const saveImportDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => SaveImportDraftInput.parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertStoreStaff(userId);
    await assertSafeUrl(data.url);
    const jobs = await import("@/lib/store-import-jobs.server");
    if (jobs.importJobLedgerEnabled()) {
      await jobs.assertImportPreviewReady(data.requestId, userId, data.url);
      await jobs.authorizeImportPreviewDraft(data.requestId, userId, data.url);
    }
    const { isSafePublicImportUrl } = await import("@/lib/product-import-agent-json");
    const normalized = normalizeImportedProduct({
      url: data.url,
      title: data.title,
      description: data.description ?? null,
      images: (data.images ?? []).filter(isSafePublicImportUrl),
      price_cents: data.supplierPriceCents ?? null,
      currency: data.currency ?? null,
      brand: data.brandClaim ?? null,
      product_type: data.productType ?? null,
      gtin: data.gtin ?? null,
      mpn: data.mpn ?? null,
      variants: data.variants ?? [],
      source_product_id: data.sourceProductId ?? null,
      confidence: data.confidence ?? null,
      extractor: data.extractor ?? null,
      warnings: data.extractionWarnings,
      stock_signal: data.stockSignal ?? null,
      shipping_facts: data.shippingFacts ?? null,
    });
    const draft = await insertImportDraft(userId, normalized, data.requestId);
    if (jobs.importJobLedgerEnabled()) {
      // A receipt failure is surfaced, never reported as a finished import.
      // The private draft remains recoverable via its idempotent request ID.
      await jobs.completePreviewImportJob(data.requestId, userId, data.url, draft.id);
    }
    await auditImportDraft({
      userId,
      action: "store.import_draft",
      targetId: draft.id,
      after: { slug: draft.slug, source_url: data.url },
    });
    return { ...draft, publishBlockers: normalized.publishBlockers };
  });

/**
 * Versioned structured-agent JSON -> PRIVATE catalog draft.
 * Re-parse the ORIGINAL untrusted JSON on the server. Client previews are
 * informational and cannot bless prices, stock, SKU or publication authority.
 * This shares the same normalized/durable/idempotent writer as URL imports.
 * Contract for Agent 4's MCP adapter: { rawJson, rowIndex, requestId }.
 */
export const saveStructuredAgentImportDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        rawJson: z.string().min(2).max(250_000),
        rowIndex: z.number().int().min(0).max(59),
        requestId: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertStoreStaff(userId);
    const jobs = await import("@/lib/store-import-jobs.server");
    let ticket: Awaited<ReturnType<typeof jobs.beginImportJob>> | null = null;
    if (jobs.importJobLedgerEnabled()) {
      ticket = await jobs.beginImportJob({
        requestId: data.requestId, userId, sourceKind: "structured_json",
        fingerprint: await jobs.fingerprintImportSource(data.rawJson + "\\n" + data.rowIndex),
        preferredExtractor: "structured_agent_json", authorizeDraft: true,
      });
      if (!ticket.claimed) {
        if (ticket.state === "completed" && ticket.draftId) {
          const recovered = await supabaseAdmin.from("products")
            .select("id,slug,title,metadata").eq("id", ticket.draftId).maybeSingle();
          if (!recovered.error && recovered.data &&
              (recovered.data.metadata as any)?.import_request?.actor_id === userId) {
            return { id: recovered.data.id, slug: recovered.data.slug,
              title: recovered.data.title, publishBlockers: ["Review saved draft before publishing."] };
          }
        }
        throw new Error("IMPORT_JOB_REQUEST_ALREADY_RUNNING_OR_FAILED");
      }
    }
    try {
    const { parseAgentProductJson } = await import("@/lib/product-import-agent-json");
    const row = parseAgentProductJson(data.rawJson)[data.rowIndex];
    if (!row) throw new Error(`$.products[${data.rowIndex}]: No product at this index.`);
    // A string can parse as a safe-looking URL without its hostname actually
    // resolving publicly. Reuse the existing server-only DNS/SSRF validator.
    await assertSafeUrl(row.source_url);
    const normalized = normalizeImportedProduct({
      url: row.source_url,
      title: row.title,
      description: row.description,
      images: row.images,
      price_cents: row.price_cents,
      currency: row.currency,
      brand: row.brand,
      product_type: null,
      gtin: null,
      mpn: null,
      variants: row.variants.map((variant) => ({
        size: variant.size,
        color: variant.color,
        sku: variant.sku,
        price_cents: variant.price_cents,
        stock: variant.stock,
        gtin: variant.gtin ?? null,
        mpn: variant.mpn ?? null,
        raw_options: variant.raw_options ?? {},
        source_variant_id: variant.source_variant_id ?? null,
      })),
      confidence: null,
      extractor: "structured_agent_json",
      warnings: row.import_warnings,
    });
    const draft = await insertImportDraft(userId, normalized, data.requestId);
    if (ticket) {
      await jobs.finishImportJob({
        requestId: data.requestId, userId,
        attemptNumber: ticket.attemptNumber, outcome: "completed",
        draftId: draft.id,
        attempts: [{ stage: "normalize", status: "success",
          detail: "Validated structured JSON saved as a private draft." }],
      });
    }
    await auditImportDraft({
      userId,
      action: "store.import_draft",
      targetId: draft.id,
      after: { slug: draft.slug, source_url: row.source_url, source: "structured_agent_json" },
    });
    return { ...draft, publishBlockers: normalized.publishBlockers };
    } catch (error) {
      if (ticket) {
        await jobs.finishImportJob({
          requestId: data.requestId, userId,
          attemptNumber: ticket.attemptNumber, outcome: "failed", error,
        });
      }
      throw error;
    }
  });

/**
 * Source-job runner: staff preview/API/MCP and authenticated cron retries must
 * share ONE canonical extractor -> normalizer -> private draft writer.
 * The job ledger is the only retry authority, never a second price or stock
 * system. It is deliberately gated until Agent 5 migrates the target schema.
 */
export async function processImportUrlDraftJob(args: {
  userId: string;
  url: string;
  requestId: string;
  preferredExtractor?: string | null;
}) {
  await assertStoreStaff(args.userId);
  const { safeImportJobUrl, safeImportJobError } = await import("@/lib/store-import-job-policy");
  const jobs = await import("@/lib/store-import-jobs.server");
  if (!jobs.importJobLedgerEnabled()) {
    throw new Error("IMPORT_JOB_LEDGER_NOT_ENABLED");
  }
  const url = safeImportJobUrl(args.url);
  await assertSafeUrl(url);
  const ticket = await jobs.beginImportJob({
    requestId: args.requestId, userId: args.userId,
    sourceKind: "url", sourceUrl: url,
    preferredExtractor: args.preferredExtractor ?? null, authorizeDraft: true,
  });
  if (!ticket.claimed) {
    if (ticket.state === "completed" && ticket.draftId) {
      // Replays never overwrite an operator's edits or create another draft.
      const result = await supabaseAdmin.from("products")
        .select("id,slug,title,metadata").eq("id", ticket.draftId).maybeSingle();
      const receipt = (result.data?.metadata as any)?.import_request;
      if (result.error || !result.data || receipt?.actor_id !== args.userId) {
        throw new Error("IMPORT_JOB_DRAFT_NOT_VERIFIED");
      }
      return {
        ok: true as const,
        draft: { id: result.data.id, slug: result.data.slug, title: result.data.title },
        normalized: null,
        warnings: ["Recovered the existing import; no draft was overwritten."],
        jobState: ticket.state,
      };
    }
    return {
      ok: false as const,
      message: ticket.state === "retry_wait"
        ? "Import waiting for its bounded retry window."
        : ticket.state === "running"
          ? "Another authorized worker is already processing this request."
          : ticket.state === "failed"
            ? "This request reached its retry cap. A new reviewed import is required."
            : "This import already has a pending preview or existing draft.",
      retryAfter: ticket.retryAfter,
      recovery: ["retry_browser_import" as const, "enter_manually" as const],
    };
  }
  let attempts: ImportAttempt[] = [];
  try {
    const preview = await extractProductImportPreview(url, {
      preferredExtractor: args.preferredExtractor ?? null,
    });
    attempts = preview.attempts;
    if (!preview.title && !preview.description && preview.images.length === 0) {
      throw new Error("NO_PRODUCT_FACTS");
    }
    const normalized = normalizeImportedProduct({
      url, title: preview.title, description: preview.description,
      images: preview.images, price_cents: preview.price_cents,
      currency: preview.currency, brand: preview.brand,
      product_type: preview.product_type, gtin: preview.gtin, mpn: preview.mpn,
      variants: preview.canonical.variants.map((v) => ({
        size: v.size, color: v.color, sku: v.sku, price_cents: v.price_cents,
        stock: v.stock, gtin: v.gtin, mpn: v.mpn,
        raw_options: v.raw_options, source_variant_id: v.source_variant_id,
      })),
      source_product_id: preview.canonical.source_product_id,
      stock_signal: preview.canonical.stock_signal,
      shipping_facts: preview.canonical.shipping_facts,
      confidence: preview.canonical.confidence,
      extractor: preview.canonical.extractor, warnings: preview.canonical.warnings,
    });
    const draft = await insertImportDraft(args.userId, normalized, args.requestId);
    await jobs.finishImportJob({
      requestId: args.requestId, userId: args.userId,
      attemptNumber: ticket.attemptNumber, outcome: "completed",
      draftId: draft.id, attempts,
    });
    await auditImportDraft({
      userId: args.userId, action: "store.import_draft", targetId: draft.id,
      after: { slug: draft.slug, provider: normalized.provider, source_host: new URL(url).hostname },
    });
    return {
      ok: true as const, draft, normalized,
      warnings: preview.degraded && preview.message ? [preview.message] : [],
      jobState: "completed" as const,
    };
  } catch (error) {
    // Error detail is CLASSIFIED before persistence; provider secrets, source
    // query parameters and raw extraction bodies are NEVER in this ledger.
    await jobs.finishImportJob({
      requestId: args.requestId, userId: args.userId,
      attemptNumber: ticket.attemptNumber, outcome: "failed",
      attempts, error,
    });
    return {
      ok: false as const,
      message: safeImportJobError(error).summary,
      recovery: ["retry_browser_import" as const, "enter_manually" as const],
    };
  }
}

export const importUrlToDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ImportInput.extend({ requestId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const userId = (context as any).userId as string;
    await assertStoreStaff(userId);
    const jobs = await import("@/lib/store-import-jobs.server");
    if (jobs.importJobLedgerEnabled()) {
      return processImportUrlDraftJob({
        userId, url: data.url, requestId: data.requestId,
        preferredExtractor: data.preferredExtractor ?? null,
      });
    }
    const preview = await extractProductImportPreview(data.url, {
      preferredExtractor: data.preferredExtractor ?? null,
    });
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
      variants: preview.canonical.variants.map((v) => ({
        size: v.size,
        color: v.color,
        sku: v.sku,
        price_cents: v.price_cents,
        stock: v.stock,
        gtin: v.gtin,
        mpn: v.mpn,
        raw_options: v.raw_options,
        source_variant_id: v.source_variant_id,
      })),
      source_product_id: preview.canonical.source_product_id,
      stock_signal: preview.canonical.stock_signal,
      shipping_facts: preview.canonical.shipping_facts,
      confidence: preview.canonical.confidence,
      extractor: preview.canonical.extractor,
      warnings: preview.canonical.warnings,
    });
    const draft = await insertImportDraft(userId, normalized, data.requestId);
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
