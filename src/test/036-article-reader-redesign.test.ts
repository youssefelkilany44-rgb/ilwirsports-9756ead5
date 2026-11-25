import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderMd, withoutRepeatedArticleTitle } from "@/lib/article-markdown";
import { getPublicArticleProductLink } from "@/lib/article-product-cta";

const file = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const sourceProduct = {
  slug: "ilwir-obsidian-energy",
  title: "ILWIR Obsidian Energy",
  status: "published",
  is_active: true,
  catalog_visible: true,
  archived_at: null,
  thumb_url: "https://ilwirsports.app/obsidian.webp",
};

describe("Spec036 / new shared editorial reader", () => {
  it("renders the real Obsidian three-kit list as semantic items, not glued line breaks", () => {
    const md = [
      "Rather than forcing a single setup on every team, the collection offers:",
      "- **The Signal Jersey**: the core match top",
      "- **The Match Kit**: a coordinated combination",
      "- **The Complete Player System**: the full bundle",
      "",
      "## Size & Fit",
      "The collection is offered across sizes.",
    ].join("\n");
    const html = renderMd(md);
    expect(html).toContain("<ul>");
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).toContain("<strong>The Signal Jersey</strong>");
    expect(html).toContain("<h2>Size &amp; Fit</h2>");
    expect(html).not.toContain("<br");
    expect(html).toContain("</ul>");
  });
  it("shows the editorial title once without overwriting the author-owned Markdown", () => {
    const title = "ILWIR Obsidian Energy: Purpose-Built Kits for Unified Team Identity";
    const original = `# ${title}\n\nA match uniform should communicate focus.\n\n## Size & Fit\n\nAvailable sizes.`;
    const viewOnly = withoutRepeatedArticleTitle(original, title);
    expect(original).toContain(`# ${title}`);
    expect(viewOnly.startsWith("A match uniform")).toBe(true);
    expect(renderMd(viewOnly)).not.toContain("<h1>");
    expect(renderMd(viewOnly)).toContain("<h2>Size &amp; Fit</h2>");
    expect(withoutRepeatedArticleTitle(original, "Different title")).toBe(original);
    expect(withoutRepeatedArticleTitle("## Intro\n\nText", "Intro")).toBe("## Intro\n\nText");
  });
  it("groups numbered instructions and preserves readable paragraphs and quotes", () => {
    const html = renderMd(
      "One line\nnext soft-wrapped line.\n\n1. Check size\n2. Select kit\n\n> Verified product details only.",
    );
    expect(html).toContain("<p>One line next soft-wrapped line.</p>");
    expect(html).toContain("<ol><li>Check size</li><li>Select kit</li></ol>");
    expect(html).toContain("<blockquote><p>Verified product details only.</p></blockquote>");
  });
  it("escapes executable HTML and denies unsafe protocols", () => {
    const html = renderMd('<img src=x onerror="alert(1)"> [click](javascript:alert(1))');
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=&quot;");
    expect(html).toContain('href="#"');
    expect(renderMd("<!-- session-facts:start -->hidden<!-- session-facts:end -->")).not.toContain(
      "session-facts",
    );
  });
  it("requires a currently public buyable product before showing purchase CTA", () => {
    expect(getPublicArticleProductLink(sourceProduct)).toEqual({
      slug: "ilwir-obsidian-energy",
      title: "ILWIR Obsidian Energy",
      image_url: sourceProduct.thumb_url,
      preorder: false,
    });
    expect(getPublicArticleProductLink({ ...sourceProduct, preorder: true })?.preorder).toBe(true);
    expect(
      getPublicArticleProductLink({
        ...sourceProduct,
        thumb_url: null,
        product_images: [
          { position: 2, url: "https://ilwirsports.app/kit-2.png" },
          { position: 0, url: "https://ilwirsports.app/kit-1.png" },
        ],
      })?.image_url,
    ).toBe("https://ilwirsports.app/kit-1.png");
    expect(getPublicArticleProductLink({ ...sourceProduct, status: "draft" })).toBeNull();
    expect(getPublicArticleProductLink({ ...sourceProduct, catalog_visible: false })).toBeNull();
    expect(getPublicArticleProductLink({ ...sourceProduct, is_active: false })).toBeNull();
    expect(getPublicArticleProductLink({ ...sourceProduct, archived_at: "2026-11-10" })).toBeNull();
    expect(getPublicArticleProductLink({ ...sourceProduct, slug: "../../checkout" })).toBeNull();
  });
  it("uses one reading class in CMS/blog and review, and a real PDP Link", () => {
    const blog = file("src/routes/blog.$slug.tsx");
    const review = file("src/components/reviews/SessionReviewPublicReader.tsx");
    const cta = file("src/components/articles/ArticleProductBridge.tsx");
    const loader = file("src/lib/admin-articles.functions.ts");
    const artwork = file("src/lib/store/article-artwork-source.server.ts");
    const css = file("src/styles.css");
    expect(blog).toContain("ilwir-reading-content");
    expect(review).toContain("ilwir-reading-content");
    expect(blog).toContain("<ArticleProductBridge product={a.product_link}");
    expect(cta).toContain('to="/product/$slug"');
    expect(cta).toContain('"Explore options & buy"');
    expect(cta).toContain('"Explore options & pre-order"');
    expect(cta).toContain("trackArticleProductClick");
    expect(loader).toContain("readLinkedArticleArtwork(productId)");
    expect(artwork).toContain('client.from("store_public_products")');
    expect(artwork).toContain('client.from("store_public_product_images")');
    expect(artwork).toContain(
      "getPublicArticleProductLink({...product,product_images:images??[]})",
    );
    expect(blog).toContain("typeof f?.q");
    // Avoid SSR in UTC and browser in Malaysia printing different calendar dates.
    expect(blog).toContain('timeZone: "Asia/Kuala_Lumpur"');
    expect(
      new Date("2026-11-09T22:12:31+00:00").toLocaleDateString("en-MY", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kuala_Lumpur",
      }),
    ).toBe("10 Nov 2026");
    expect(css).toContain(".ilwir-reading-content > h2");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
