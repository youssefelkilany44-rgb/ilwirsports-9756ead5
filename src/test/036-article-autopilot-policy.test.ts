import { describe, expect, it } from "vitest";
import {
  autopilotPolicy,
  productEvidenceReady,
  shouldAutoPublishProduct,
  unsupportedProductClaims,
  verifiedProductHero,
} from "@/lib/article-autopilot-policy";

const product = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  title: "A verified ILWIR training top",
  slug: "training-top",
  description: "A training top with actual product fit guidance. The maker lists the neckline, hem and care instructions in the catalog description. The listed variants can be selected on the product detail page. This is a product-specific written record with no unsupported performance promise and with recorded seller information.",
  status: "published", is_active: true, archived_at: null, catalog_visible: true,
  thumb_url: "https://ilwirsports.app/storage/verified-training-top.webp",
};
const copy = "## Product facts\n\n" + "The verified ILWIR training top is listed in the catalog with a fit guide and a care label. ".repeat(60)
  + "\n\n## Choosing sizes\n\nUse the live variant selector on the product page.\n\n## More details\n\nCheck the source listing before purchase. [See product](/product/training-top)";
const article = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  title: "Verified ILWIR training top buying guide",
  slug: "training-top-guide",
  status: "draft",
  body_md: copy,
  author_name: "ILWIR Editorial",
  product_id: product.id,
  hero_url: product.thumb_url,
  metadata: { auto: true, article_agent: "product" },
  faq: [1, 2, 3].map((n) => ({ q: `Question ${n}?`, a: "Read the verified product record." })),
};

describe("Spec036 owner delegated automatic publisher", () => {
  it("automatically publishes genuine sufficiently supported agent work with no per-article human click", () => {
    expect(productEvidenceReady(product).publish).toBe(true);
    expect(shouldAutoPublishProduct(article, product, 84)).toEqual({ publish: true, reasons: [] });
  });
  it("reads actual product gallery imagery instead of a fake top-level icon or a video-kind string", () => {
    const gallery = { ...product, thumb_url: "", primary_media: "video", product_images: [
      { position: 2, url: "https://ilwirsports.app/store/match-kit.png" },
      { position: 1, url: "https://ilwirsports.app/store/jersey.webp" },
    ] };
    expect(verifiedProductHero(gallery)).toBe("https://ilwirsports.app/store/jersey.webp");
    expect(productEvidenceReady(gallery).publish).toBe(true);
    expect(verifiedProductHero({ thumb_url: "https://ilwirsports.app/icon-512.png", primary_media: "image" })).toBeNull();
    expect(productEvidenceReady({ ...product, thumb_url: "https://ilwirsports.app/icon-512.png" }).publish).toBe(false);
  });
  it("blocks FAQ-only invented performance promises", () => {
    const invented = { ...article, faq: [
      { q: "Does it wick?", a: "Moisture-wicking technology is guaranteed." },
      ...article.faq.slice(0, 2),
    ] };
    expect(shouldAutoPublishProduct(invented, product, 95).publish).toBe(false);
  });
  it("never auto-publishes manual or unsupported drafts", () => {
    expect(shouldAutoPublishProduct({ ...article, metadata: { auto: false } }, product, 100).reasons).toContain("not_agent_owned");
    expect(shouldAutoPublishProduct({ ...article, metadata: { auto: true, article_agent: "product", manual_lock: true } }, product, 100).reasons).toContain("manual_content_locked");
  });
  it("fails closed for archived, invisible, or unsourced products", () => {
    expect(productEvidenceReady({ ...product, archived_at: "2026-11-09" }).publish).toBe(false);
    expect(productEvidenceReady({ ...product, catalog_visible: false }).publish).toBe(false);
    expect(productEvidenceReady({ ...product, description: "top" }).reasons).toContain("insufficient_verified_product_description");
    expect(productEvidenceReady({ ...product, description: "Detailed product source with verified fabric-free fit and care guidance, available sizes, descriptions of available digital features and the actual package names for choosing the correct kit." }).publish).toBe(true);
    expect(productEvidenceReady({ ...product, thumb_url: "not-a-real-image" }).publish).toBe(false);
  });
  it("blocks invented product claims unless supplier describes them", () => {
    expect(unsupportedProductClaims("This jersey is UPF 50 and 4-way stretch", "")).toEqual(["UPF 50", "4-way stretch"]);
    expect(unsupportedProductClaims("This jersey is UPF 50", "UPF 50 protection is in the source.")).toEqual([]);
    expect(shouldAutoPublishProduct({ ...article, body_md: copy + " UPF 50" }, product, 95).publish).toBe(false);
  });
  it("requires substantial readable article, real hero, link, FAQs and score", () => {
    expect(shouldAutoPublishProduct(article, product, 79).reasons).toContain("readiness_below_autopublish_80");
    expect(shouldAutoPublishProduct({ ...article, body_md: "short" }, product, 100).reasons).toContain("thin_article");
    expect(shouldAutoPublishProduct({ ...article, faq: [] }, product, 100).reasons).toContain("insufficient_faq");
    expect(shouldAutoPublishProduct({ ...article, hero_url: null }, product, 100).reasons).toContain("missing_real_hero");
  });
  it("sets bounded cost and supports dry-run without a publishing approval switch", () => {
    expect(autopilotPolicy({})).toMatchObject({ publishMode: "automatic", dryRun: false, maxProductsPerTick: 2, maxAiGenerationsPerDay: 10 });
    expect(autopilotPolicy({ ILWIR_AGENT_DRY_RUN: "1" }).dryRun).toBe(true);
    expect(autopilotPolicy({ ILWIR_AGENT_PRODUCTS_PER_TICK: "999" }).maxProductsPerTick).toBe(3);
    expect(autopilotPolicy({ ILWIR_AGENT_AI_DAILY_LIMIT: "99" }).maxAiGenerationsPerDay).toBe(10);
    expect(autopilotPolicy({ ILWIR_AGENT_AI_DAILY_LIMIT: "0" }).maxAiGenerationsPerDay).toBe(0);
  });
});
