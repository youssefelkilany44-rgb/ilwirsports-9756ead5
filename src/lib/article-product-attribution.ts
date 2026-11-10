import { getAdsConsent } from "@/components/ads/AdSenseLoader";

/** Consent-gated, non-monetary blog→PDP intent only. Never pretend this is a sale. */
export type ArticleProductPlacement = "intro" | "after_article";
const publicSlug = /^[a-z0-9](?:[a-z0-9-]{0,150})$/i;

export function articleProductClickPayload(
  articleSlug: string, productSlug: string, placement: ArticleProductPlacement,
) {
  if (!publicSlug.test(articleSlug) || !publicSlug.test(productSlug)) return null;
  return {
    article_slug: articleSlug, product_slug: productSlug, placement,
    source: "ilwir_editorial",
  } as const;
}

export function trackArticleProductClick(
  articleSlug: string, productSlug: string, placement: ArticleProductPlacement,
): boolean {
  const payload = articleProductClickPayload(articleSlug, productSlug, placement);
  if (!payload || typeof window === "undefined" || getAdsConsent() !== "granted") return false;
  const tag = (window as Window & {
    gtag?: (command: "event", eventName: string, data: Record<string, string>) => void;
  }).gtag;
  if (typeof tag !== "function") return false;
  try {
    tag("event", "article_product_cta_click", payload);
    return true;
  } catch {
    // User navigation must never fail due to a blocked or broken analytics tag.
    return false;
  }
}
