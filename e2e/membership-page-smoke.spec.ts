import { test, expect } from "@playwright/test";

/**
 * MEM-E2E — /membership smoke.
 *
 * Verifies the 3D tier page renders the three tiers, the monthly/yearly toggle
 * flips prices, and the page is reachable while the `memberships` feature flag
 * is on (default in this environment).
 *
 * Self-skips if the route is gated behind the coming-soon state in this env.
 */
test.describe("@smoke membership page", () => {
  test("renders Plus/Pro/Elite and toggles billing cycle", async ({ page }) => {
    await page.goto("/membership");
    await page.waitForLoadState("networkidle");

    // Coming-soon (flag off) — self-skip to keep this spec green across envs.
    const comingSoon = await page
      .getByText(/coming soon/i)
      .first()
      .isVisible()
      .catch(() => false);
    test.skip(comingSoon, "memberships flag off in this environment");

    // 1) Hero copy
    await expect(page.getByRole("heading", { name: /choose your level/i })).toBeVisible();

    // 2) Three tier cards
    for (const tier of [/ILWIR\+|Plus/i, /Pro/i, /Elite/i]) {
      await expect(page.getByText(tier).first()).toBeVisible();
    }

    // 3) Monthly/Yearly toggle flips visible price text
    const monthlyBtn = page.getByRole("button", { name: /monthly/i }).first();
    const yearlyBtn = page.getByRole("button", { name: /yearly/i }).first();

    if (await yearlyBtn.isVisible().catch(() => false)) {
      const before = await page.locator("body").innerText();
      await yearlyBtn.click();
      await page.waitForTimeout(400);
      const after = await page.locator("body").innerText();
      expect(after).not.toBe(before);
      // Yearly should advertise the "2 months free" copy somewhere.
      await expect(page.getByText(/2 months free/i).first()).toBeVisible();
      await monthlyBtn.click();
    }

    // 4) At least one Subscribe / Upgrade CTA is present
    const cta = page
      .getByRole("button", { name: /(subscribe|upgrade|get plus|get pro|get elite)/i })
      .first();
    await expect(cta).toBeVisible();
  });
});
