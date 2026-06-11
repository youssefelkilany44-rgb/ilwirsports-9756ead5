/**
 * E2E: route-level errorComponent CTAs.
 *
 * Forces each detail route into its error state by visiting an obviously
 * invalid slug/id and asserts:
 *  - The friendly title is shown (no raw error text)
 *  - Clicking the secondary CTA navigates to the listing page
 *  - Clicking Retry keeps the user on the same URL (loader re-runs)
 *
 * Run:
 *   PLAYWRIGHT_BASE_URL=https://id-preview--<id>.lovable.app \
 *     bunx playwright test e2e/route-error-fallback.spec.ts
 */
import { test, expect } from "@playwright/test";

const CASES = [
  {
    name: "session",
    path: "/sessions/__does_not_exist__",
    title: /couldn't load this session/i,
    cta: /go back/i,
    landing: /\/sessions$/,
  },
  {
    name: "venue",
    path: "/venues/__does_not_exist__",
    title: /venue not found or unavailable/i,
    cta: /browse all venues/i,
    landing: /\/sessions$/,
  },
  {
    name: "club",
    path: "/clubs/__does_not_exist__",
    title: /club not found/i,
    cta: /discover clubs/i,
    landing: /\/clubs$/,
  },
  {
    name: "tournament",
    path: "/tournament/__does_not_exist__",
    title: /tournament not found/i,
    cta: /browse tournaments/i,
    landing: /\/tournaments$/,
  },
];

for (const c of CASES) {
  test(`${c.name} error fallback shows friendly copy and CTAs work`, async ({ page }) => {
    await page.goto(c.path);

    // Friendly title rendered
    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    await expect(alert.getByRole("heading", { level: 1 })).toHaveText(c.title);

    // No raw stack/error leak in body
    const body = (await page.locator("body").innerText()).toLowerCase();
    expect(body).not.toContain("typeerror");
    expect(body).not.toContain("at loader");

    // Retry keeps URL stable
    const retry = page.getByTestId("route-error-retry");
    if (await retry.count()) {
      await retry.first().click();
      await expect(page).toHaveURL(new RegExp(c.path.replace(/[/]/g, "\\/")));
    }

    // Secondary CTA navigates to the listing
    const link = page.getByRole("link", { name: c.cta });
    await link.first().click();
    await expect(page).toHaveURL(c.landing);
  });
}
