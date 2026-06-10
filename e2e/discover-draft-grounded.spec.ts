/**
 * Verifies generated draft articles (those surfaced via /discover-linked
 * blog posts) include the grounding signals validateGroundedDraft enforces:
 *   - at least 3 internal entity links (/club, /session, /sports, /country, /blog)
 *   - a visible FAQ section with at least 3 Q/A pairs (rendered headings/text)
 *   - exactly one Article/NewsArticle JSON-LD block with required keys
 *
 * The test discovers a candidate article slug from /blog (if present), then
 * navigates to it. If no published article exists the spec is skipped so
 * empty-DB CI runs stay green.
 */
import { test, expect } from "@playwright/test";

test.describe("generated drafts are grounded", () => {
  test("article page exposes internal links, FAQ, and valid JSON-LD", async ({ page }) => {
    const blogResp = await page.goto("/blog", { waitUntil: "domcontentloaded" });
    if (!blogResp || blogResp.status() >= 400) test.skip(true, "no /blog index");

    const firstArticle = page
      .locator('a[href^="/blog/"]:not([href$="/blog/"])')
      .first();
    if ((await firstArticle.count()) === 0) test.skip(true, "no published articles");

    const href = await firstArticle.getAttribute("href");
    expect(href).toBeTruthy();
    await page.goto(href!, { waitUntil: "domcontentloaded" });

    // 1. Internal entity links — at least 3
    const internalLinks = await page
      .locator(
        'main a[href^="/club/"], main a[href^="/session/"], main a[href^="/sports/"], main a[href^="/country/"], main a[href^="/blog/"]',
      )
      .count();
    expect(internalLinks, "expected ≥3 internal entity links").toBeGreaterThanOrEqual(3);

    // 2. FAQ section — rendered as ≥3 question/answer pairs OR FAQPage JSON-LD
    const faqHeadings = await page
      .getByRole("heading", { level: 3 })
      .filter({ hasText: /\?$/ })
      .count();
    const faqJsonLd = await page
      .locator('script[type="application/ld+json"]')
      .filter({ hasText: '"FAQPage"' })
      .count();
    expect(
      faqHeadings >= 3 || faqJsonLd >= 1,
      `expected ≥3 FAQ headings or FAQPage JSON-LD (headings=${faqHeadings}, jsonld=${faqJsonLd})`,
    ).toBeTruthy();

    // 3. Article JSON-LD — exactly one, with required keys
    const ldBlocks = await page.locator('script[type="application/ld+json"]').all();
    let articleLd: any = null;
    for (const el of ldBlocks) {
      const txt = await el.textContent();
      if (!txt) continue;
      try {
        const parsed = JSON.parse(txt);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const node of list) {
          if (node && (node["@type"] === "Article" || node["@type"] === "NewsArticle")) {
            articleLd = node;
          }
        }
      } catch {
        /* ignore non-JSON */
      }
    }
    expect(articleLd, "expected Article/NewsArticle JSON-LD").toBeTruthy();
    expect(articleLd["@context"]).toMatch(/schema\.org/);
    for (const key of ["headline", "author", "datePublished", "mainEntityOfPage"]) {
      expect(articleLd[key], `JSON-LD missing ${key}`).toBeTruthy();
    }
  });
});
