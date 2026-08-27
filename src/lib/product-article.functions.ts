/**
 * Product → SEO marketing article generator ("the store markets itself").
 *
 * When a product is created/published, ILWIR can auto-draft a rich, 1,000-word
 * SEO article for it (problem→solution narrative, fabric tech, size guide table,
 * FAQ, and a conversion CTA to the PDP). Reuses the existing `articles` table
 * and the Lovable AI gateway — no new schema, no migration.
 *
 * Design notes:
 *  - The AI call and DB writes go through `supabaseAdmin` (service role), same as
 *    `generateArticleDraft`. Drafts are saved with status='draft' for human review.
 *  - The pure helpers (`buildProductArticleMessages`, `ProductArticleOutput`,
 *    `ensurePdpCta`, `slugifyProductArticle`) are exported for unit testing without
 *    touching the network.
 *  - The auto-hook (`maybeAutoDraftProductArticle`) is best-effort and OFF by
 *    default; it only runs when `ILWIR_AUTO_PRODUCT_ARTICLE=1` so publishing never
 *    incurs surprise AI cost or latency unless the owner opts in. It never throws.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  clampText,
  coerceArticleDraft,
  DEFAULT_ARTICLE_LIMITS,
} from "@/lib/article-draft-coercion";

/** ILWIR athletic values threaded into every product narrative. */
export const PRODUCT_ARTICLE_PILLARS = [
  "Iman",
  "Leadership",
  "Workrate",
  "Ikhlas",
  "Respect",
] as const;

export const ProductArticleOutput = z.object({
  title: z.string().min(1).max(120),
  slug: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-z0-9-]+$/),
  excerpt: z.string().max(280),
  seo_title: z.string().max(60),
  meta_description: z.string().max(160),
  body_md: z.string().min(600),
  faq: z
    .array(z.object({ q: z.string().min(1).max(200), a: z.string().min(1).max(800) }))
    .min(3)
    .max(6),
});
export type ProductArticleDraft = z.infer<typeof ProductArticleOutput>;

export { clampText };

/**
 * Repair a raw product-article response before validating it.
 *
 * Delegates to the shared coercion so the product drafter and the city-hub
 * drafter cannot drift apart again — they previously held separate copies of
 * the same schema, and fixing one left the other crashing.
 */
export function coerceProductArticle(raw: unknown): unknown {
  return coerceArticleDraft(raw, DEFAULT_ARTICLE_LIMITS);
}

/**
 * Parse a model response into a draft, repairing recoverable defects first.
 * Every generation path goes through this so the two call sites cannot drift.
 */
export function parseProductArticle(raw: unknown): ProductArticleDraft {
  return ProductArticleOutput.parse(coerceProductArticle(raw));
}

export type ProductArticleInput = {
  title: string;
  slug: string;
  description?: string | null;
  price_cents?: number | null;
  currency?: string | null;
  sizes?: string[];
  packages?: string[];
  /** First product photo, used as the article hero. */
  hero_url?: string | null;
};

export function slugifyProductArticle(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Human-readable price for the prompt, resilient to missing values. */
function priceLabel(p: ProductArticleInput): string {
  if (p.price_cents == null || !Number.isFinite(p.price_cents)) return "see store for price";
  return `${p.currency || "MYR"} ${(p.price_cents / 100).toFixed(2)}`;
}

/**
 * Build the system + user messages for the product article. Pure/deterministic
 * so it can be unit-tested. `pdpPath` is the canonical PDP link the body must
 * point at for conversion.
 */
export function buildProductArticleMessages(p: ProductArticleInput): {
  system: string;
  user: string;
  pdpPath: string;
} {
  const pdpPath = `/product/${p.slug}`;
  const sizes = (p.sizes ?? []).filter(Boolean);
  const sizeLine = sizes.length ? sizes.join(", ") : "XS, S, M, L, XL, 2XL, 3XL, 4XL, 5XL, 6XL";
  const packageLine = (p.packages ?? []).filter(Boolean).join(", ");

  const system =
    `You are ILWIR Editorial — the publishing voice of ILWIR Sports, a premium Muslim ` +
    `sportswear brand for football & futsal performance apparel built on modesty-first ` +
    `athletic engineering. Write SEO-grade English that is premium and motivating, never ` +
    `spammy. Thread the ILWIR values (${PRODUCT_ARTICLE_PILLARS.join(", ")}) naturally. ` +
    `Use markdown headings (##, ###), short paragraphs, and one markdown size-guide table. ` +
    `Every article MUST include at least one markdown link to the product page. ` +
    `Output STRICT JSON only — no prose, no code fences.`;

  const user = [
    `Write a 1000+ word SEO product article for this ILWIR Sports product.`,
    ``,
    `Product: ${p.title}`,
    `Price: ${priceLabel(p)}`,
    p.description ? `Supplier/base description (rewrite in ILWIR brand voice, do not copy verbatim):\n${p.description}` : "",
    packageLine ? `Packages: ${packageLine}` : "",
    `Available sizes: ${sizeLine}`,
    `Product page (PDP) URL to link for conversion: ${pdpPath}`,
    ``,
    `Required structure:`,
    `- Catchy H1-style title (also returned in "title") including the product + a benefit.`,
    `- Player problem→solution narrative (heat, sweat, modesty, movement on the pitch).`,
    `- A "## Fabric & Performance" section with real technical detail (moisture-wicking,`,
    `  4-way stretch, breathable knit, flat seams, full-length compression coverage).`,
    `- A "## Size Guide" section containing a markdown table mapping ILWIR sizes`,
    `  (${sizeLine}) to chest/height guidance.`,
    `- A "## Why ILWIR" section tying the product to the ILWIR values.`,
    `- A closing conversion CTA paragraph with a markdown link to ${pdpPath}.`,
    ``,
    `Return JSON matching this TypeScript type:`,
    `{`,
    `  title: string;             // ≤110 chars, product + benefit`,
    `  slug: string;              // url-safe, lowercase, dashes only, ≤80 chars`,
    `  excerpt: string;           // ≤240 chars`,
    `  seo_title: string;         // ≤60 chars`,
    `  meta_description: string;  // ≤155 chars`,
    `  body_md: string;           // 1000+ words markdown, includes the size-guide table and a link to ${pdpPath}`,
    `  faq: { q: string; a: string }[]; // 3-6 real buyer questions (sizing, wash care, delivery, modesty)`,
    `}`,
  ]
    .filter(Boolean)
    .join("\n");

  return { system, user, pdpPath };
}

/**
 * Defensive guarantee that the body links to the PDP even if the model forgot.
 * Idempotent: if a link to `pdpPath` already exists, returns the body unchanged.
 */
export function ensurePdpCta(bodyMd: string, pdpPath: string, productTitle: string): string {
  if (bodyMd.includes(`(${pdpPath})`) || bodyMd.includes(pdpPath)) return bodyMd;
  const cta = `\n\n---\n\n**Ready to play in it?** [Shop the ${productTitle} →](${pdpPath})\n`;
  return `${bodyMd.trimEnd()}${cta}`;
}

/** FAQPage JSON-LD for the article FAQ, used by the PDP/article renderer + tests. */
export function buildFaqJsonLd(faq: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

async function assertAdmin(userId: string) {
  const { data, error } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error(error.message);
  if (!(data ?? []).some((r: any) => r.role === "admin" || r.role === "store_manager"))
    throw new Error("Admin access required");
}

async function loadProductForArticle(productId: string): Promise<ProductArticleInput> {
  const { data, error } = await supabaseAdmin
    .from("products")
    .select(
      "title, slug, description, price_cents, currency, thumb_url, primary_media, product_images(url, position), product_variants(size, product_packages:package_id(title))",
    )
    .eq("id", productId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Product not found");
  const variants = (data.product_variants ?? []) as any[];
  const sizes = Array.from(new Set(variants.map((v) => v.size).filter(Boolean)));
  const packages = Array.from(
    new Set(variants.map((v) => v.product_packages?.title).filter(Boolean)),
  );
  return {
    title: data.title,
    slug: data.slug,
    description: data.description,
    price_cents: data.price_cents,
    currency: data.currency,
    sizes,
    packages,
    hero_url: pickProductHero(data),
  };
}

/**
 * The image a product article should lead with.
 *
 * The readiness gate requires a hero, and auto-drafted product articles had
 * none — the drafter never looked at the product's own photos, so every draft
 * lost those points and the editor was told to "Click AI hero" for a picture
 * that already existed on the product. Prefers the first gallery image by
 * position, then the thumbnail. Returns null rather than a placeholder: a wrong
 * hero is worse than a missing one.
 */
export function pickProductHero(product: {
  product_images?: Array<{ url?: string | null; position?: number | null }> | null;
  thumb_url?: string | null;
  primary_media?: string | null;
}): string | null {
  const images = (product.product_images ?? [])
    .filter((i) => typeof i?.url === "string" && i.url!.trim())
    .slice()
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  if (images.length) return images[0].url!.trim();
  const thumb = (product.thumb_url ?? "").trim();
  if (thumb) return thumb;
  const primary = (product.primary_media ?? "").trim();
  // primary_media may hold a non-image kind (video); only use a real URL.
  if (primary.startsWith("http") || primary.startsWith("/")) return primary;
  return null;
}

async function callGatewayJson(system: string, user: string): Promise<unknown> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new Error("Missing LOVABLE_API_KEY");
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      // Cost guard: long-form product article — generous on purpose. Unbounded output was the default
      // on every AI call in the app, so a runaway generation billed
      // for tokens nobody reads.
      max_tokens: 6000,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
      temperature: 0.7,
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    if (res.status === 429) throw new Error("AI rate limit — try again in a moment");
    if (res.status === 402) throw new Error("AI credits exhausted — top up workspace credits");
    throw new Error(`AI gateway error ${res.status}: ${txt.slice(0, 200)}`);
  }
  const json = (await res.json()) as any;
  const raw = json?.choices?.[0]?.message?.content;
  if (!raw) throw new Error("AI returned empty response");
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error("AI returned non-JSON content");
  }
}

/** Ensure the chosen slug is free in `articles`; suffix on collision. */
async function uniqueArticleSlug(preferred: string): Promise<string> {
  let slug = preferred;
  const { data: existing } = await supabaseAdmin
    .from("articles")
    .select("slug")
    .eq("slug", slug)
    .maybeSingle();
  if (existing) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
  return slug;
}

/**
 * Assemble a ready-to-save product article draft from an AI response and the
 * source product. Pure (no network/db) so the transform is unit-testable.
 */
export function assembleProductArticle(
  parsed: ProductArticleDraft,
  product: ProductArticleInput,
  pdpPath: string,
) {
  const slug = parsed.slug || slugifyProductArticle(parsed.title);
  const body_md = ensurePdpCta(parsed.body_md, pdpPath, product.title);
  return {
    ...parsed,
    slug,
    body_md,
    hero_url: product.hero_url ?? null,
    sport_slug: "store",
    country_code: null as string | null,
    city: null as string | null,
    author_name: "ILWIR Editorial",
    status: "draft" as const,
  };
}

/** On-demand: draft a marketing article for a product. Admin-only. */
export const generateProductArticleDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ productId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).userId);
    const product = await loadProductForArticle(data.productId);
    const { system, user, pdpPath } = buildProductArticleMessages(product);
    const parsed = parseProductArticle(await callGatewayJson(system, user));
    const assembled = assembleProductArticle(parsed, product, pdpPath);
    assembled.slug = await uniqueArticleSlug(assembled.slug);
    return assembled;
  });

/**
 * Best-effort auto-draft on product publish. OFF unless ILWIR_AUTO_PRODUCT_ARTICLE=1.
 * Never throws — publishing must never break or slow down on article failure.
 * De-dupes: skips if a store article already exists whose body links to this PDP.
 */
export async function maybeAutoDraftProductArticle(productId: string): Promise<
  { created: false; reason: string } | { created: true; slug: string }
> {
  try {
    if (process.env.ILWIR_AUTO_PRODUCT_ARTICLE !== "1") return { created: false, reason: "disabled" };
    if (!process.env.LOVABLE_API_KEY) return { created: false, reason: "no_api_key" };
    const product = await loadProductForArticle(productId);
    const pdpPath = `/product/${product.slug}`;

    // De-dupe: an existing store article that references this PDP means we're done.
    const { data: dupe } = await supabaseAdmin
      .from("articles")
      .select("id")
      .eq("sport_slug", "store")
      .ilike("body_md", `%${pdpPath}%`)
      .maybeSingle();
    if (dupe) return { created: false, reason: "already_exists" };

    const { system, user } = buildProductArticleMessages(product);
    const parsed = parseProductArticle(await callGatewayJson(system, user));
    const assembled = assembleProductArticle(parsed, product, pdpPath);
    assembled.slug = await uniqueArticleSlug(assembled.slug);

    // Persist the SEO fields the model was asked for. They were generated and
    // validated here and then dropped on insert, so every auto-drafted "SEO
    // article" shipped with no seo_title, no meta_description and no FAQ —
    // no JSON-LD, no search snippet. The batch drafter already wrote all three.
    const { error } = await supabaseAdmin.from("articles").insert({
      slug: assembled.slug,
      title: assembled.title,
      excerpt: assembled.excerpt,
      seo_title: assembled.seo_title,
      meta_description: assembled.meta_description,
      body_md: assembled.body_md,
      faq: assembled.faq,
      hero_url: assembled.hero_url,
      author_name: assembled.author_name,
      sport_slug: assembled.sport_slug,
      status: "draft",
    });
    if (error) return { created: false, reason: error.message };
    return { created: true, slug: assembled.slug };
  } catch (e: any) {
    return { created: false, reason: e?.message ?? "unknown_error" };
  }
}

/**
 * Keep a product's marketing article in step with the product itself.
 *
 * A published article for a product nobody can buy is a dead end: the reader
 * lands on 1,000 words of persuasion, clicks the CTA, and finds an unavailable
 * PDP. When a product stops being purchasable, its article is returned to
 * `draft` so it leaves the public index and the sitemap; when the product comes
 * back, the article is republished.
 *
 * Deliberately reversible — the article is never deleted, because the copy is
 * expensive to regenerate and the product usually comes back (a restock, a
 * seasonal re-list). Best-effort and silent: product lifecycle must never fail
 * on an article write.
 */
export async function syncProductArticleVisibility(
  productSlug: string,
  purchasable: boolean,
): Promise<{ changed: number; reason?: string }> {
  try {
    const pdpPath = `/product/${productSlug}`;
    const nextStatus = purchasable ? "published" : "draft";
    const previousStatus = purchasable ? "draft" : "published";

    const { data: rows, error } = await supabaseAdmin
      .from("articles")
      .select("id, status")
      .eq("sport_slug", "store")
      .eq("status", previousStatus)
      .ilike("body_md", `%${pdpPath}%`);
    if (error) return { changed: 0, reason: error.message };
    const ids = (rows ?? []).map((r: any) => r.id);
    if (!ids.length) return { changed: 0, reason: "no_matching_articles" };

    // Republishing an article that was never live needs a published_at, or it
    // sorts to the bottom of every date-ordered index.
    const patch = purchasable
      ? { status: nextStatus, published_at: new Date().toISOString() }
      : { status: nextStatus };

    const { error: upErr } = await supabaseAdmin.from("articles").update(patch).in("id", ids);
    if (upErr) return { changed: 0, reason: upErr.message };
    return { changed: ids.length };
  } catch (e: any) {
    return { changed: 0, reason: e?.message ?? "unknown_error" };
  }
}

/**
 * Whether a product row is purchasable by a customer right now. Mirrors the
 * conditions the storefront uses to decide a product is buyable, so the article
 * lifecycle cannot drift from what the shopper actually sees.
 */
export function isProductPurchasable(p: {
  is_active?: boolean | null;
  archived_at?: string | null;
  status?: string | null;
  catalog_visible?: boolean | null;
}): boolean {
  if (p.is_active === false) return false;
  if (p.archived_at) return false;
  if (p.catalog_visible === false) return false;
  if (p.status && p.status !== "published" && p.status !== "live") return false;
  return true;
}
