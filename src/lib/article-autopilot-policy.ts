import { articleStyleFlags } from "@/lib/article-style-policy";
/**
 * Autonomous publisher policy, Spec 036.
 *
 * The owner delegates routine publication and source-backed revisions with
 * a private original backup, but not fabrication or explicit editor-lock overrides.
 * This pure gate is used *after* server readiness and source-record checks.
 */
export type AutoArticle = {
  id?: string;
  status?: string | null;
  title?: string | null;
  slug?: string | null;
  body_md?: string | null;
  excerpt?: string | null;
  seo_title?: string | null;
  meta_description?: string | null;
  hero_url?: string | null;
  author_name?: string | null;
  faq?: unknown;
  metadata?: unknown;
  product_id?: string | null;
  session_id?: string | null;
};

export type AutoProduct = {
  id: string;
  title: string;
  slug: string;
  updated_at?: string | null;
  description?: string | null;
  status?: string | null;
  is_active?: boolean | null;
  archived_at?: string | null;
  catalog_visible?: boolean | null;
  thumb_url?: string | null;
  primary_media?: string | null;
  product_images?: Array<{ url?: string | null; position?: number | null }> | null;
};

export type AutoDecision = {
  publish: boolean;
  reasons: string[];
};

/** Source-bound image only. A site icon/logo is not evidence of an actual product. */
export function verifiedProductHero(source: Pick<AutoProduct, "product_images" | "thumb_url" | "primary_media">): string | null {
  const photos = (source.product_images ?? []).slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  for (const image of [...photos.map((p) => p.url), source.thumb_url, source.primary_media]) {
    const url = (image ?? "").trim();
    if (!/^https:\/\/[^\s/]+\/\S+$/i.test(url)) continue;
    if (/\/(?:icon-\d+|favicon|logo)(?:\.[a-z0-9]+)?(?:[?#]|$)/i.test(url)) continue;
    if (!/\.(?:png|jpe?g|webp|avif)(?:[?#]|$)/i.test(url)) continue;
    return url;
  }
  return null;
}

/**
 * The live ILWIR product detail page is the source for an auto product guide.
 * This is catalog provenance, not an independent review or a guarantee of specs.
 */
export function verifiedProductSource(product: Pick<AutoProduct, "id" | "slug">):
  { kind: "public_product"; source_product_id: string; url: string } | null {
  if (!product.id || !/^[a-z0-9][a-z0-9-]*$/i.test(product.slug)) return null;
  return {
    kind: "public_product",
    source_product_id: product.id,
    url: `https://ilwirsports.app/product/${product.slug}`,
  };
}

export function hasRecordedSources(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim().length > 0;
  return value !== null && typeof value === "object" && Object.keys(value).length > 0;
}

const claimPattern = /\b(?:UPF\s*\d+|\d+\s*GSM|\d+\s*%\s*(?:cotton|polyester|spandex|nylon)|\d+[- ]way\s*stretch|moisture[- ]wicking|quick[- ]dry|anti[- ]odou?r|UV protection|waterproof|sweatproof|flat seams|compression fit|certified|laboratory.tested|guaranteed delivery|ships? in \d+ days)\b/gi;
export function unsupportedProductClaims(body: string, source: string): string[] {
  const facts = source.toLowerCase();
  const claims: string[] = [...(body.match(claimPattern) ?? [])];
  if (!/\b(?:size chart|measured garment dimensions|measurement chart)\b/i.test(source)) {
    claims.push(...(body.match(/\b(?:verified size chart|specific garment measurements can be viewed|size chart on the product page)\b/gi) ?? []));
  }
  return [...new Set(claims.filter((value) => !facts.includes(value.toLowerCase())))];
}

/**
 * Remove two recurring model assertions about an unverified size chart.
 * Only a public supplier record can substantiate that measurements exist.
 * This pure, conservative patch does not invent a chart or touch a manually
 * locked draft. Caller backs up the article before applying changes.
 */
export function correctUnverifiedSizingPromises(
  body: string,
  faq: Array<{ q: string; a: string }>,
  verifiedSource: string,
): { body: string; faq: Array<{ q: string; a: string }>; changed: boolean } {
  if (/\b(?:size chart|size guide with measurements|garment measurements)\b/i.test(verifiedSource)) {
    return { body, faq, changed: false };
  }
  const updatedBody = body
    .replace(
      /If you require exact chest, shoulder, or length dimensions, refer directly to the verified size chart on the product page before placing an order\./gi,
      "For exact garment dimensions, contact ILWIR before ordering; the public listing confirms size options, not measured dimensions.",
    )
    .replace(
      /(?:refer to|check) the verified size chart on the product page\.?/gi,
      "ask ILWIR for verified garment dimensions before ordering.",
    );
  const updatedFaq = faq.map((item) => ({
    ...item,
    a: item.a.replace(
      /Specific garment measurements can be viewed directly on the official product page before completing checkout\./gi,
      "The listing confirms available sizes, but garment measurements are not verified here. Ask ILWIR SPORTS before ordering if dimensions matter.",
    ),
  }));
  return {
    body: updatedBody, faq: updatedFaq,
    changed: updatedBody !== body || updatedFaq.some((item, i) => item.a !== faq[i]?.a),
  };
}

export function productEvidenceReady(product: AutoProduct): AutoDecision {
  const reasons: string[] = [];
  if (!product.id || !product.slug || !product.title) reasons.push("missing_product_identity");
  if (product.status !== "published" && product.status !== "live") reasons.push("product_not_published");
  if (product.is_active === false || product.archived_at || product.catalog_visible === false) reasons.push("product_not_buyable");
  // Source quality is checked again against actual product facts and article claims.
  // 150 verified source characters plus a real image is sufficient to TRY a
  // guarded rewrite; it is never sufficient to auto-publish weak output.
  if ((product.description ?? "").trim().length < 150) reasons.push("insufficient_verified_product_description");
  if (!verifiedProductHero(product)) {
    reasons.push("product_hero_not_verified");
  }
  return { publish: reasons.length === 0, reasons };
}

export function shouldAutoPublishProduct(
  article: AutoArticle,
  product: AutoProduct,
  readinessScore: number,
): AutoDecision {
  const reasons = [...productEvidenceReady(product).reasons];
  const meta = article.metadata && typeof article.metadata === "object" && !Array.isArray(article.metadata)
    ? article.metadata as Record<string, unknown> : {};
  if (article.status !== "draft") reasons.push("not_draft");
  if (meta.auto !== true || meta.article_agent !== "product") reasons.push("not_agent_owned");
  if (meta.manual_lock === true || meta.auto === false) reasons.push("manual_content_locked");
  if (article.product_id !== product.id) reasons.push("source_product_mismatch");
  if (!(article.title ?? "").trim() || !(article.slug ?? "").trim()) reasons.push("missing_article_identity");
  if (!(article.author_name ?? "").trim()) reasons.push("author_not_attributed");
  if (!verifiedProductHero(product) || !/^https:\/\//i.test(article.hero_url ?? "")) reasons.push("missing_real_hero");
  const body = article.body_md ?? "";
  if (articleStyleFlags([article.title, body, article.excerpt, article.seo_title, article.meta_description, JSON.stringify(article.faq)].join("\n")).length) reasons.push("article_style_flags_remaining");
  // Product guides may be concise when catalogue facts are limited;
  // never require filler purely to reach a word-count target.
  if (body.split(/\s+/).filter(Boolean).length < 300) reasons.push("thin_article");
  if ((body.match(/^##\s+/gm) ?? []).length < 2) reasons.push("missing_readable_sections");
  if (!body.includes(`/product/${product.slug}`)) reasons.push("missing_canonical_product_link");
  if (!Array.isArray(article.faq) || article.faq.filter((item: any) =>
    item && typeof item.q === "string" && item.q.trim() && typeof item.a === "string" && item.a.trim()
  ).length < 3) reasons.push("insufficient_faq");
  const faqText = Array.isArray(article.faq) ? article.faq.map((item: any) => `${item?.q ?? ""} ${item?.a ?? ""}`).join(" ") : "";
  const unsupported = unsupportedProductClaims(
    [article.title ?? "", body, faqText].join("\n"),
    `${product.title}\n${product.description ?? ""}`,
  );
  if (unsupported.length) reasons.push("unsupported_claims:" + unsupported.slice(0, 5).join(","));
  if (readinessScore < 80) reasons.push("readiness_below_autopublish_80");
  return { publish: reasons.length === 0, reasons };
}

export type AutopilotPolicy = {
  publishMode: "automatic";
  maxProductsPerTick: number;
  maxAiGenerationsPerDay: number;
  dryRun: boolean;
};

export function autopilotPolicy(env: Record<string, string | undefined>): AutopilotPolicy {
  const bounded = (raw: string | undefined, fallback: number, maximum: number) => {
    const value = Number(raw);
    return raw && Number.isInteger(value) && value >= 0 ? Math.min(value, maximum) : fallback;
  };
  return {
    publishMode: "automatic",
    maxProductsPerTick: bounded(env.ILWIR_AGENT_PRODUCTS_PER_TICK, 2, 3),
    // The durable (day, kind, slot) ledger permits at most ten provider
    // generation claims/day. Source readiness can make actual output zero.
    maxAiGenerationsPerDay: bounded(env.ILWIR_AGENT_AI_DAILY_LIMIT, 10, 10),
    dryRun: env.ILWIR_AGENT_DRY_RUN === "1",
  };
}
