/**
 * Playwright SEO smoke — loads a representative set of public pages
 * and asserts:
 *  - self-referencing <link rel="canonical">
 *  - meta robots is not noindex
 *  - at least one application/ld+json structured-data block
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.SEO_SMOKE_BASE_URL ?? "https://ilwirsports.app";

const PAGES = [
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

for (const path of PAGES) {
  test(`SEO: ${path}`, async ({ page }) => {
    const resp = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    expect(resp?.status(), `status for ${path}`).toBe(200);

    const canonical = await page
      .locator('link[rel="canonical"]')
      .first()
      .getAttribute("href");
    expect(canonical, `canonical missing on ${path}`).toBe(`${BASE}${path}`);

    const robots =
      (await page.locator('meta[name="robots"]').first().getAttribute("content")) ?? "";
    expect(robots.toLowerCase(), `${path} must not be noindex`).not.toContain("noindex");

    const jsonLdCount = await page.locator('script[type="application/ld+json"]').count();
    expect(jsonLdCount, `${path} missing JSON-LD`).toBeGreaterThan(0);
  });
}
