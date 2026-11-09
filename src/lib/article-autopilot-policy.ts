/**
 * Autonomous publisher policy, Spec 036.
 *
 * The owner delegates routine publication to the article agent, but does not
 * delegate permission to invent evidence or overwrite authored articles.
 * This pure gate is used *after* server readiness and source-record checks.
 */
export type AutoArticle = {
  id?: string;
  status?: string | null;
  title?: string | null;
  slug?: string | null;
  body_md?: string | null;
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
  description?: string | null;
  status?: string | null;
  is_active?: boolean | null;
  archived_at?: string | null;
  catalog_visible?: boolean | null;
  thumb_url?: string | null;
  primary_media?: string | null;
};

export type AutoDecision = {
  publish: boolean;
  reasons: string[];
};

const claimPattern = /\b(?:UPF\s*\d+|\d+\s*GSM|\d+\s*%\s*(?:cotton|polyester|spandex|nylon)|\d+[- ]way\s*stretch|waterproof|certified|laboratory.tested|guaranteed delivery|ships? in \d+ days)\b/gi;
export function unsupportedProductClaims(body: string, source: string): string[] {
  const facts = source.toLowerCase();
  const claims = body.match(claimPattern) ?? [];
  return [...new Set(claims.filter((value) => !facts.includes(value.toLowerCase())))];
}

export function productEvidenceReady(product: AutoProduct): AutoDecision {
  const reasons: string[] = [];
  if (!product.id || !product.slug || !product.title) reasons.push("missing_product_identity");
  if (product.status !== "published" && product.status !== "live") reasons.push("product_not_published");
  if (product.is_active === false || product.archived_at || product.catalog_visible === false) reasons.push("product_not_buyable");
  if ((product.description ?? "").trim().length < 180) reasons.push("insufficient_verified_product_description");
  if (![product.thumb_url, product.primary_media].some((url) => /^https:\/\//i.test(url ?? ""))) {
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
  if (!/^https:\/\//i.test(article.hero_url ?? "")) reasons.push("missing_real_hero");
  const body = article.body_md ?? "";
  if (body.split(/\s+/).filter(Boolean).length < 600) reasons.push("thin_article");
  if ((body.match(/^##\s+/gm) ?? []).length < 3) reasons.push("missing_readable_sections");
  if (!body.includes(`/product/${product.slug}`)) reasons.push("missing_canonical_product_link");
  if (!Array.isArray(article.faq) || article.faq.filter((item: any) =>
    item && typeof item.q === "string" && item.q.trim() && typeof item.a === "string" && item.a.trim()
  ).length < 3) reasons.push("insufficient_faq");
  const unsupported = unsupportedProductClaims(body, `${product.title}\n${product.description ?? ""}`);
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
    maxProductsPerTick: bounded(env.ILWIR_AGENT_PRODUCTS_PER_TICK, 1, 3),
    // The durable daily-kind UNIQUE claim permits exactly one generation/day.
    // Increase this cap only with a multi-slot lease migration and spend tests.
    maxAiGenerationsPerDay: bounded(env.ILWIR_AGENT_AI_DAILY_LIMIT, 1, 1),
    dryRun: env.ILWIR_AGENT_DRY_RUN === "1",
  };
}
