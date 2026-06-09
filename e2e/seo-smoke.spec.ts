/**
 * Playwright SEO smoke — public pages must self-canonical, expose
 * structured data, render exactly one visible <h1>, and hero images
 * must carry non-empty alt text. Private pages must be noindex.
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.SEO_SMOKE_BASE_URL ?? "https://ilwirsports.app";

const PUBLIC = [
  "/",
  "/sports-malaysia",
  "/sports-app-malaysia",
  "/muslim-sports-app",
  "/find-sports-partner-malaysia",
  "/futsal-malaysia",
  "/badminton-malaysia",
  "/padel-malaysia",
  "/pickleball-malaysia",
  "/futsal-kuala-lumpur",
  "/badminton-petaling-jaya",
  "/padel-subang",
  "/blog",
  "/blog/best-futsal-courts-kuala-lumpur",
  "/elite",
  "/host",
  "/play",
];

const PRIVATE = ["/admin", "/admin/login", "/auth/callback", "/login"];

for (const path of PUBLIC) {
  test(`SEO public: ${path}`, async ({ page }) => {
    const resp = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    expect(resp?.status(), `status for ${path}`).toBeLessThan(400);

    const canonical = await page.locator('link[rel="canonical"]').first().getAttribute("href");
    expect(canonical, `${path} canonical`).toBe(`${BASE}${path}`);

    const robots =
      (await page.locator('meta[name="robots"]').first().getAttribute("content")) ?? "";
    expect(robots.toLowerCase(), `${path} robots`).not.toContain("noindex");

    const jsonLd = await page.locator('script[type="application/ld+json"]').count();
    expect(jsonLd, `${path} JSON-LD`).toBeGreaterThan(0);

    // Exactly one visible H1.
    const h1s = page.locator("h1:visible");
    await expect(h1s, `${path} should have exactly one visible <h1>`).toHaveCount(1);

    // Hero image alt coverage: first <img> in the first <section> / <header>
    // / <main> must have a non-empty alt. Skip pages with no hero <img>.
    const hero = page
      .locator("header img, section img, main img")
      .first();
    if ((await hero.count()) > 0) {
      const alt = (await hero.getAttribute("alt")) ?? "";
      expect(alt.trim().length, `${path} hero image alt`).toBeGreaterThan(0);
    }
  });
}

for (const path of PRIVATE) {
  test(`SEO private: ${path} noindex`, async ({ page }) => {
    const resp = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    // Acceptable: page renders with noindex, OR is redirected away from public surface.
    if (resp && resp.status() >= 200 && resp.status() < 300) {
      const robots =
        (await page.locator('meta[name="robots"]').first().getAttribute("content")) ?? "";
      expect(robots.toLowerCase(), `${path} must be noindex`).toContain("noindex");
    }
  });
}
