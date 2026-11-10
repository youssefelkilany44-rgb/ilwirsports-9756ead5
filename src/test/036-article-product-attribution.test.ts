import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
vi.mock("@/components/ads/AdSenseLoader", () => ({ getAdsConsent: vi.fn(() => "denied") }));
import { getAdsConsent } from "@/components/ads/AdSenseLoader";
import { articleProductClickPayload, trackArticleProductClick } from "@/lib/article-product-attribution";

describe("Spec036 article-to-product CTA: truthful, consent-aware measurement", () => {
  const tag = vi.fn();
  beforeEach(() => {
    vi.mocked(getAdsConsent).mockReturnValue("denied");
    tag.mockReset();
    Object.defineProperty(window, "gtag", { configurable: true, writable: true, value: tag });
  });
  afterEach(() => { delete (window as Window & { gtag?: unknown }).gtag; });
  it("only forms a PII-free non-monetary event from canonical article/product slugs", () => {
    expect(articleProductClickPayload("obsidian-energy-guide", "ilwir-obsidian-energy", "intro")).toEqual({
      article_slug: "obsidian-energy-guide", product_slug: "ilwir-obsidian-energy",
      placement: "intro", source: "ilwir_editorial",
    });
    expect(articleProductClickPayload("https://private.example?a=1", "ilwir-obsidian-energy", "intro")).toBeNull();
    expect(articleProductClickPayload("valid", "../../account", "after_article")).toBeNull();
  });
  it("never emits to third-party tags without consent", () => {
    expect(trackArticleProductClick("article", "product", "intro")).toBe(false);
    expect(tag).not.toHaveBeenCalled();
  });
  it("emits only an intent click after granted consent, not fabricated order or price events", () => {
    vi.mocked(getAdsConsent).mockReturnValue("granted");
    expect(trackArticleProductClick("article", "product", "after_article")).toBe(true);
    expect(tag).toHaveBeenCalledTimes(1);
    expect(tag).toHaveBeenCalledWith("event", "article_product_cta_click", {
      article_slug: "article", product_slug: "product",
      placement: "after_article", source: "ilwir_editorial",
    });
  });
  it("does not interrupt shopping when analytics is unavailable or throws", () => {
    vi.mocked(getAdsConsent).mockReturnValue("granted");
    delete (window as Window & { gtag?: unknown }).gtag;
    expect(trackArticleProductClick("article", "product", "intro")).toBe(false);
    Object.defineProperty(window, "gtag", { configurable: true, writable: true, value: vi.fn(() => { throw Error("blocked"); }) });
    expect(trackArticleProductClick("article", "product", "intro")).toBe(false);
  });
  it("CTA is a source-gated official PDP link, clicking it is the sole analytics trigger", () => {
    const cta = readFileSync(resolve(process.cwd(), "src/components/articles/ArticleProductBridge.tsx"), "utf8");
    const loader = readFileSync(resolve(process.cwd(), "src/lib/admin-articles.functions.ts"), "utf8");
    expect(cta).toContain('to="/product/$slug"');
    expect(cta).toContain('onClick={() => { trackArticleProductClick(');
    expect(cta).toContain('"Explore options & pre-order"');
    expect(cta).toContain('"Explore options & buy"');
    expect(loader).toContain('archived_at,preorder,thumb_url');
  });
});
