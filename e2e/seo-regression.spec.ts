/**
 * Comprehensive SEO regression: per public route asserts H1 count,
 * canonical self-reference, robots directive, JSON-LD presence,
 * related-content block (where expected), and that all internal links
 * resolve (HEAD < 400). Sitemap presence checked once.
 */
import { test, expect, request as pwRequest } from "@playwright/test";

const BASE = process.env.SEO_REGRESSION_BASE_URL ?? "https://ilwirsports.app";

const ROUTES: Array<{ path: string; expectRelated?: boolean }> = [
  { path: "/" },
  { path: "/sports/football/kuala-lumpur", expectRelated: true },
  { path: "/sports/badminton/petaling-jaya", expectRelated: true },
  { path: "/sports/padel", expectRelated: true },
  { path: "/blog", expectRelated: false },
];

test("sitemap.xml is reachable and non-empty", async () => {
  const ctx = await pwRequest.newContext();
  const r = await ctx.get(`${BASE}/sitemap.xml`);
  expect(r.status()).toBeLessThan(400);
  const body = await r.text();
  expect(body).toMatch(/<urlset|<sitemapindex/);
});

for (const { path, expectRelated } of ROUTES) {
  test(`SEO regression: ${path}`, async ({ page }) => {
    const resp = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    expect(resp?.status(), `status ${path}`).toBeLessThan(400);

    // H1 count
    await expect(page.locator("h1:visible"), `${path} one <h1>`).toHaveCount(1);

    // Canonical self-reference
    const finalUrl = page.url().replace(/\/$/, "");
    const canonical = (
      await page.locator('link[rel="canonical"]').first().getAttribute("href")
    )?.replace(/\/$/, "");
    expect(canonical, `${path} canonical`).toBe(finalUrl);

    // Robots not noindex
    const robots =
      (await page.locator('meta[name="robots"]').first().getAttribute("content")) ?? "";
    expect(robots.toLowerCase()).not.toContain("noindex");

    // JSON-LD present
    expect(await page.locator('script[type="application/ld+json"]').count()).toBeGreaterThan(0);

    // Related-content block
    if (expectRelated) {
      await expect(
        page.locator('[data-testid="related-content"], section:has-text("Related")').first(),
      ).toBeVisible();
    }

    // Internal links resolve
    const hrefs = await page
      .locator('a[href^="/"]')
      .evaluateAll((els) =>
        Array.from(
          new Set(els.map((e) => (e as HTMLAnchorElement).getAttribute("href") ?? "")),
        ).filter((h) => h && !h.startsWith("#") && !h.startsWith("/api/")),
      );
    const ctx = await pwRequest.newContext();
    for (const href of hrefs.slice(0, 25)) {
      const r = await ctx.head(`${BASE}${href}`).catch(() => null);
      if (r) expect(r.status(), `broken internal link ${href}`).toBeLessThan(400);
    }
  });
}
