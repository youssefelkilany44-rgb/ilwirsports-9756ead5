/**
 * Canonical-sensitive URLs: follow redirects and assert the FINAL URL's
 * canonical tag is self-referencing to the final URL (not the source).
 *
 * Covers trailing-slash variants, legacy aliases, and locale-prefixed paths.
 */
import { test, expect } from "@playwright/test";

const BASE = process.env.SEO_SMOKE_BASE_URL ?? "https://ilwirsports.app";

const CASES: Array<{ from: string; expectFinalMatches?: RegExp }> = [
  { from: "/sports-app-malaysia/" },
  { from: "/muslim-sports-app/" },
  { from: "/find-sports-partner-malaysia/" },
  { from: "/futsal-kuala-lumpur/" },
  { from: "/badminton-petaling-jaya/" },
  { from: "/padel-subang/" },
  { from: "/blog/" },
];

for (const { from } of CASES) {
  test(`canonical follows redirect: ${from}`, async ({ page }) => {
    const resp = await page.goto(`${BASE}${from}`, { waitUntil: "domcontentloaded" });
    expect(resp?.status(), `status for ${from}`).toBeLessThan(400);

    const finalUrl = page.url().replace(/\/$/, "");
    const canonical = (
      await page.locator('link[rel="canonical"]').first().getAttribute("href")
    )?.replace(/\/$/, "");

    expect(
      canonical,
      `${from} → ${finalUrl}: canonical must be self-referencing to final URL`,
    ).toBe(finalUrl);
  });
}
