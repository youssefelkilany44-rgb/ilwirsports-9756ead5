import { sha256Hex } from "@/lib/sha256";
import {
  unsupportedProductClaims,
  verifiedProductHero,
  type AutoArticle,
  type AutoProduct,
} from "@/lib/article-autopilot-policy";
import { runtimeCanonicalLink, type ArticleRuntimeReport } from "@/lib/article-runtime-policy";
export { ARTICLE_RUNTIME_SKILLS, ARTICLE_UPSTREAM_PINS } from "@/lib/article-runtime-policy";

const base = {
  version: "1.0.0",
  owner: "agent04",
  reviewer: "deterministic_policy_not_independent_editor",
  permissions: ["public_catalog", "agent_owned_draft"],
  tools: ["local_pure_validation"],
  sourceRequirements: ["current catalog", "bound article revision"],
  dependencies: [],
  timeoutMs: 1000,
  budget: "no_provider_calls",
  retry: "only_on_changed_input",
  failure: "block_publication",
} as const;
export const ARTICLE_SKILLS = [
  {
    ...base,
    name: "product_fact_check",
    purpose: "Reject unsupported catalog claims",
    inputs: ["title", "body", "faq", "catalog"],
    outputs: ["unsupported_claims"],
    qualityGate: "zero known unsupported claims",
  },
  {
    ...base,
    name: "editorial_originality",
    purpose: "Detect repetitive padding and duplicated sections",
    inputs: ["body"],
    outputs: ["word_count", "repeated_paragraphs", "duplicate_headings"],
    qualityGate: "no repeated substantive paragraphs or headings",
  },
  {
    ...base,
    name: "source_and_link_check",
    purpose: "Validate source image and product link; flag unverified outbound citations",
    inputs: ["body", "hero", "catalog"],
    outputs: ["link_errors", "hero_match"],
    qualityGate: "source link and approved hero; no unverified external citations",
  },
] as const;
export const ARTICLE_MODEL_REVIEW_SKILL = {
  ...base,
  name: "separate_model_review",
  purpose: "Fresh-context evidence and editorial review",
  reviewer: "gateway_model_fresh_context",
  tools: ["approved_model_gateway"],
  dependencies: ARTICLE_SKILLS.map((s) => s.name),
  timeoutMs: 25000,
  budget: "versioned_pipeline_review_allowance_one_per_leased_tick_legacy_one_daily_slot",
  retry: "three_attempts_one_hour_minimum_and_new_daily_slot",
  qualityGate: "score>=90; no critical or quality defects",
  inputs: ["article", "current_product_facts", "source_revision"],
  outputs: ["score", "critical", "quality"],
  failure: "block_publication",
} as const;
export type ArticleSkillInput = {
  article: AutoArticle;
  product: AutoProduct;
  articleVersion: string;
  sourceFingerprint: string;
  runtime?: ArticleRuntimeReport;
};
export function evaluateArticleSkills(input: ArticleSkillInput) {
  const { article, product } = input;
  const body = article.body_md ?? "",
    faq = Array.isArray(article.faq) ? article.faq : [];
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const paragraphs = body
    .split(/\n\s*\n/)
    .map(normalize)
    .filter((s) => s.split(" ").length >= 12);
  const headings = [...body.matchAll(/^#{2,4}\s+(.+)$/gm)].map((m) => normalize(m[1]));
  const repeated = paragraphs.length - new Set(paragraphs).size,
    duplicateHeadings = headings.length - new Set(headings).size;
  const claims = unsupportedProductClaims(
    [article.title, body, ...faq.map((x) => JSON.stringify(x))].join("\n"),
    [product.title, product.description].join("\n"),
  );
  const canonical = "/product/" + product.slug;
  // Product-only source evidence does not justify third-party citations. Review
  // additional external sources in a later verified-source skill before allowing them.
  const hrefs = [...body.matchAll(/\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]);
  const unverified = hrefs.filter(
    (h) =>
      h !== canonical &&
      h !== "https://ilwirsports.app" + canonical &&
      !h.startsWith("#") &&
      !(
        input.runtime?.state === "prepared" &&
        input.runtime.verifiedLinks.includes(runtimeCanonicalLink(h) ?? "")
      ),
  );
  const approved = verifiedProductHero(product);
  const results = [
    {
      name: ARTICLE_SKILLS[0].name,
      version: ARTICLE_SKILLS[0].version,
      pass: claims.length === 0,
      metrics: { unsupported_claim_count: claims.length },
    },
    {
      name: ARTICLE_SKILLS[1].name,
      version: ARTICLE_SKILLS[1].version,
      pass:
        words >= 300 &&
        repeated === 0 &&
        duplicateHeadings === 0 &&
        (!input.runtime ||
          input.runtime.stages.find((s) => s.name === "originality")?.state === "passed"),
      metrics: {
        word_count: words,
        repeated_paragraphs: repeated,
        duplicate_headings: duplicateHeadings,
        substantive_target: words >= 2000 && words <= 3000,
      },
    },
    {
      name: ARTICLE_SKILLS[2].name,
      version: ARTICLE_SKILLS[2].version,
      pass:
        approved !== null &&
        article.hero_url === approved &&
        hrefs.some((h) => h === canonical || h === "https://ilwirsports.app" + canonical) &&
        unverified.length === 0 &&
        (!input.runtime || input.runtime.state === "prepared"),
      metrics: {
        unverified_link_count: unverified.length,
        approved_hero: approved !== null && article.hero_url === approved,
      },
    },
  ];
  const gallery = (product.product_images ?? [])
    .map((i) => [i.position ?? null, i.url ?? null])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const fingerprint = sha256Hex(
    JSON.stringify([
      input.articleVersion,
      input.sourceFingerprint,
      article.title,
      article.body_md,
      article.faq,
      article.hero_url,
      article.excerpt,
      article.seo_title,
      article.meta_description,
      article.author_name,
      product.id,
      product.title,
      product.description,
      product.slug,
      product.updated_at,
      product.thumb_url,
      product.primary_media,
      gallery,
      input.runtime?.fingerprint ?? null,
    ]),
  );
  return {
    fingerprint,
    version: "1.0.0",
    pass: results.every((r) => r.pass),
    results,
    ...(input.runtime ? { runtime: input.runtime } : {}),
    independent_review: "not_performed" as const,
  };
}
