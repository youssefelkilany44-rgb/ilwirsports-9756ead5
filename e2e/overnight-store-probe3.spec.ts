// Overnight probe 3: what does /store request? Log API responses + failures.
import { test, expect } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4186";

test("store data layer", async ({ page }) => {
  test.setTimeout(180000);
  const failures: number[] = [];
  page.on("response", async (r) => {
    const url = r.url();
    if (url.includes("supabase") || url.includes("/api/") || url.includes("rest/v1")) {
      if (r.status() >= 400) failures.push(r.status());
    }
  });
  page.on("requestfailed", (r) => {
    if (/supabase|\/api\/|rest\/v1/.test(r.url())) failures.push(0);
  });
  await page.goto(`${BASE}/store`, { waitUntil: "commit", timeout: 90000 });
  await page.waitForTimeout(15000);
  await expect(page.locator('a[href^="/product/"]').first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/RM\s?\d/i).first()).toBeVisible();
  expect(failures, "Catalogue API response failures").toEqual([]);
  const body = (await page.locator("body").innerText());
  const hasEmpty = /no products|nothing here|empty|coming soon|check back/i.test(body);
  console.log("EMPTY_STATE_HINT=" + hasEmpty);
  // dump section headings to see which grids rendered
  const heads = await page.locator("h1, h2, h3").allInnerTexts();
  console.log("HEADINGS=" + JSON.stringify(heads.slice(0, 30)));
});
