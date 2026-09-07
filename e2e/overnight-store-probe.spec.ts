// Overnight mission browser probe: Store catalogue + PDP + cart routes.
// Usage: npx playwright test ../overnight-store-probe.spec.ts --project=chromium
// (placed at repo root so testDir ./e2e still resolves; run with explicit path)
import { test, expect } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:4186";

test.describe("overnight store probe", () => {
  test("/store renders catalogue (not stuck loading)", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
    page.on("pageerror", (e) => errors.push("PAGEERROR: " + String(e).slice(0, 200)));
    await page.goto(`${BASE}/store`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(8000);
    const body = (await page.locator("body").innerText()).slice(0, 2000);
    await page.screenshot({ path: "test-results/overnight-store.png", fullPage: false });
    console.log("STORE_BODY_HEAD:\n" + body);
    console.log("CONSOLE_ERRORS:" + JSON.stringify(errors.slice(0, 10)));
    await expect(page.locator('a[href^="/product/"]').first()).toBeVisible({ timeout: 30000 });
    await expect(page.getByText(/RM\s?\d/i).first()).toBeVisible();
    expect(errors, "Catalogue console/runtime errors").toEqual([]);
  });

  test("/cart and /checkout/guest render without crash", async ({ page }) => {
    test.setTimeout(180000);
    for (const route of ["/cart", "/checkout/guest"]) {
      await page.goto(`${BASE}${route}`, { waitUntil: "commit", timeout: 90000 });
      await page.waitForTimeout(10000);
      const body = (await page.locator("body").innerText()).slice(0, 500);
      console.log(`${route} HEAD: ` + body.replace(/\n/g, " | ").slice(0, 300));
      await page.screenshot({ path: `test-results/overnight${route.replace(/\//g, "-")}.png` });
      expect(body.length).toBeGreaterThan(20);
    }
  });
});
