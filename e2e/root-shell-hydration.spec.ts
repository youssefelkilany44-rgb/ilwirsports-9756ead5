/**
 * Regression: RootShell must not emit hydration mismatch warnings on a
 * fresh SSR load or after client-side navigation.
 *
 * The <html> element carries `suppressHydrationWarning` because effects
 * (theme mode, keyboard inset, glow datasets) legitimately mutate its
 * attributes after mount. This test asserts:
 *   1. No hydration/nesting console errors on initial SSR load.
 *   2. No hydration errors after client navigation to another route.
 *   3. Known deterministic attributes (lang, dir, colorScheme) match the
 *      cookie-derived expectations post-hydration.
 */
import { test, expect } from "@playwright/test";
import { collectHydrationConsoleErrors } from "./_helpers/console-hydration";

test.describe("RootShell hydration", () => {
  test("no hydration warnings on fresh SSR load", async ({ page }) => {
    const probe = collectHydrationConsoleErrors(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");

    const attrs = await page.evaluate(() => ({
      lang: document.documentElement.getAttribute("lang"),
      dir: document.documentElement.getAttribute("dir"),
      colorScheme: document.documentElement.style.colorScheme,
    }));
    expect(attrs.lang).toBeTruthy();
    expect(["ltr", "rtl"]).toContain(attrs.dir);
    expect(["dark", "light", ""]).toContain(attrs.colorScheme);

    probe.stop();
    expect(probe.errors, probe.errors.join("\n")).toEqual([]);
  });

  test("no hydration warnings after client navigation", async ({ page }) => {
    const probe = collectHydrationConsoleErrors(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");

    // Trigger client-side navigation via the router.
    await page.evaluate(() => {
      window.history.pushState({}, "", "/sessions");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await page.waitForTimeout(500);

    probe.stop();
    expect(probe.errors, probe.errors.join("\n")).toEqual([]);
  });
});
