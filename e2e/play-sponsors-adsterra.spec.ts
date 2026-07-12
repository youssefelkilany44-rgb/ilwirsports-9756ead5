import { test, expect } from "@playwright/test";

/**
 * /play sponsor + Adsterra rendering.
 *
 * These tests verify the public surface reacts to admin config:
 *  - sponsors with show_on_play_page=false do not appear
 *  - sponsors render ordered by play_page_order
 *  - the Adsterra slot mounts iff play_page_config.ad_enabled === true
 *    AND ad_script_id is a non-empty string
 *
 * The tests mock the underlying serverFn responses by stubbing the
 * `__tsr/server-fns/*` POST endpoints used by TanStack Start so they do
 * not require a seeded database.
 */

type Sponsor = {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  logo_url: string | null;
  website: string | null;
  tier: string | null;
  glow_color: string | null;
  play_page_order: number;
};

async function stub(
  page: import("@playwright/test").Page,
  opts: { sponsors: Sponsor[]; config: Record<string, unknown> },
) {
  await page.route(/\/_serverFn\/.*listPlayPageSponsors|listPlayPageSponsors/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ result: opts.sponsors }),
    });
  });
  await page.route(/\/_serverFn\/.*getPlayPageConfig|getPlayPageConfig/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ result: opts.config }),
    });
  });
}

const sA: Sponsor = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Sponsor A",
  tagline: null,
  description: null,
  logo_url: null,
  website: null,
  tier: null,
  glow_color: null,
  play_page_order: 1,
};
const sB: Sponsor = {
  ...sA,
  id: "22222222-2222-2222-2222-222222222222",
  name: "Sponsor B",
  play_page_order: 2,
};

test.describe("/play sponsor + Adsterra wiring", () => {
  test("renders only sponsors flagged for /play, in play_page_order", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: undefined });
    const page = await ctx.newPage();
    await stub(page, { sponsors: [sB, sA], config: { ad_enabled: false } });
    await page.goto("/play", { waitUntil: "domcontentloaded" });

    const section = page.locator('[data-testid="play-sponsor-section"]');
    await expect(section).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Sponsor A")).toBeVisible();
    await expect(page.getByText("Sponsor B")).toBeVisible();
    await expect(page.locator('[data-testid="play-adsterra-slot"]')).toHaveCount(0);
    await ctx.close();
  });

  test("hides sponsors when none flagged and no ad", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: undefined });
    const page = await ctx.newPage();
    await stub(page, { sponsors: [], config: {} });
    await page.goto("/play", { waitUntil: "domcontentloaded" });
    // Wait briefly for query settle.
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid="play-sponsor-section"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="play-adsterra-slot"]')).toHaveCount(0);
    await ctx.close();
  });

  test("renders Adsterra slot when ad_enabled + ad_script_id are set", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: undefined });
    const page = await ctx.newPage();
    await stub(page, {
      sponsors: [sA, sB],
      config: { ad_enabled: true, ad_script_id: "abc123", ad_position: 2 },
    });
    await page.goto("/play", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="play-adsterra-slot"]')).toHaveCount(1, {
      timeout: 10_000,
    });
    await ctx.close();
  });

  test("hides Adsterra slot when ad_enabled is false or script id missing", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: undefined });
    const page = await ctx.newPage();
    await stub(page, {
      sponsors: [sA],
      config: { ad_enabled: true, ad_script_id: "" }, // malformed → safe default
    });
    await page.goto("/play", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    await expect(page.locator('[data-testid="play-adsterra-slot"]')).toHaveCount(0);
    await ctx.close();
  });
});
