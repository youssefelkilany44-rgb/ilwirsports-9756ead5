/**
 * Spec 019 FR-019-07 / T203 — the deterministic product article.
 *
 * Built from product truth only, so it can run on the publish path (Workers, no
 * AI call) and can never hallucinate. The shape is answer-first, which is what
 * AEO/GEO surfaces reward: the first paragraph says what the thing is, who it is
 * for, what it costs and how it arrives.
 *
 * The FAQ and CTA are reused, not reinvented: `fillProductSeo` (T202) owns the
 * FAQ copy and `ensurePdpCta` owns the call to action.
 */
import { ensurePdpCta, slugifyProductArticle, PRODUCT_ARTICLE_PILLARS } from "@/lib/product-article.functions";
import { fillProductSeo, type ProductSeoProduct, type SeoFaq } from "@/lib/store/product-seo";

export type ProductArticleProduct = ProductSeoProduct & {
  /** Optional sport slug, for the internal link back to the sport's sessions. */
  sport_slug?: string | null;
};

export type ProductArticleDraft = {
  title: string;
  slug: string;
  body_md: string;
  seo_title: string;
  meta_description: string;
  excerpt: string;
  faq: SeoFaq[];
  pillars: string[];
};

/** The public PDP path for a product slug. */
export function pdpPathFor(slug: string): string {
  return `/product/${slug}`;
}

function priceSentence(product: ProductArticleProduct): string {
  const cents = typeof product.price_cents === "number" ? product.price_cents : null;
  if (cents === null) return "";
  if (cents === 0) return "It is free to claim.";
  const currency = (product.currency ?? "MYR").trim() || "MYR";
  const amount = (cents / 100).toFixed(2).replace(/\.00$/, "");
  return `It costs ${currency} ${amount}.`;
}

function deliverySentence(product: ProductArticleProduct): string {
  const kind = (product.product_kind ?? "physical").trim();
  if (kind === "digital_download") return "It is a digital download — nothing is shipped.";
  if (kind === "external_link") return "Checkout happens on the partner's own site.";
  if (kind === "power_up") return "It activates on your ILWIR profile once payment is confirmed.";
  const method = (product.delivery_method ?? "").trim();
  return method ? `It is delivered as ${method}.` : "It ships within Malaysia.";
}

function audienceSentence(product: ProductArticleProduct): string {
  const kind = (product.product_kind ?? "physical").trim();
  if (kind === "power_up") return "It is for members who want to level up faster.";
  if (kind === "external_link") return "It is for members looking beyond the ILWIR catalogue.";
  if (kind === "digital_download") return "It is for members who want it straight away.";
  return "It is made for Muslim athletes who train and compete in modest kit.";
}

/**
 * Deterministic markdown for a product article. Same input always yields the
 * same output — there is no model call anywhere in this file.
 */
export function buildProductArticle(product: ProductArticleProduct): ProductArticleDraft {
  const title = product.title.trim();
  const slug = product.slug.trim() || slugifyProductArticle(title);
  const pdp = pdpPathFor(slug);

  const seo = fillProductSeo(product);
  const faq: SeoFaq[] = seo.faq ?? [];
  const pillars = seo.pillars ?? [...PRODUCT_ARTICLE_PILLARS];

  const intro = [
    `${title} is available now from ILWIR Sports.`,
    audienceSentence(product),
    priceSentence(product),
    deliverySentence(product),
  ]
    .filter(Boolean)
    .join(" ");

  const pillarLines = pillars
    .map((pillar) => `- **${pillar}** — part of how ILWIR builds athletes, on and off the field.`)
    .join("\n");

  const faqBlock = faq.length
    ? `\n\n## Frequently asked questions\n\n${faq
        .map((row) => `**${row.q}**\n\n${row.a}`)
        .join("\n\n")}\n`
    : "";

  const sportSlug = (product.sport_slug ?? "").trim();
  const sportLink = sportSlug ? `\n\nBrowse [${sportSlug} sessions](/sessions?sport=${sportSlug}).\n` : "";

  const bodyWithoutCta = [
    `# ${title}`,
    "",
    intro,
    "",
    `[View ${title} on the store](${pdp})`,
    "",
    "## Built on ILWIR pillars",
    "",
    pillarLines,
    faqBlock,
    sportLink,
  ]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();

  const body_md = ensurePdpCta(bodyWithoutCta, pdp, title);

  const seoTitle = (seo.metadata.seo_title as string | undefined) ?? title;
  const metaDescription =
    (seo.metadata.seo_description as string | undefined) ?? intro.slice(0, 155);

  return {
    title,
    slug,
    body_md,
    seo_title: seoTitle,
    meta_description: metaDescription,
    excerpt: intro.slice(0, 200),
    faq,
    pillars,
  };
}
