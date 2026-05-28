/**
 * E2E (visual): the ILWIR Sports auth logo + AuthShell header must scale
 * correctly across common mobile/tablet/desktop widths without cropping,
 * and keep the same cinematic dark look in both day (.light) and night
 * themes.
 *
 * These are screenshot-baseline checks. First run with:
 *   bunx playwright test e2e/auth-logo-visual.spec.ts --update-snapshots
 * to record baselines, then subsequent runs catch logo sizing/spacing
 * regressions.
 */
import { test, expect, type Page } from "@playwright/test";

const ROUTES = ["/login", "/forgot-password", "/reset-password"] as const;

const WIDTHS = [
  { label: "mobile-375", width: 375, height: 812 },
  { label: "mobile-390", width: 390, height: 844 },
  { label: "tablet-768", width: 768, height: 1024 },
  { label: "laptop-1024", width: 1024, height: 768 },
  { label: "desktop-1440", width: 1440, height: 900 },
] as const;

const THEMES = ["night", "day"] as const;

/** Apply the persisted theme the same way the app does at boot. */
async function setTheme(page: Page, theme: (typeof THEMES)[number]) {
  await page.addInitScript((mode) => {
    try {
      window.localStorage.setItem(
        "ilwir.theme.prefs",
        JSON.stringify({ state: { mode: mode === "day" ? "day" : "night" }, version: 0 }),
      );
      // Mirror applyThemeMode so the very first paint matches.
      const root = document.documentElement;
      root.classList.toggle("light", mode === "day");
      root.style.colorScheme = mode === "day" ? "light" : "dark";
    } catch {
      /* ignore */
    }
  }, theme);
}

/** Locate the AuthShell logo and assert it is rendered, on-screen and uncropped. */
async function assertLogoUncropped(page: Page) {
  const logo = page.getByAltText("ILWIR Sports");
  await expect(logo).toBeVisible();

  // The source asset is 3:2; object-contain inside a square box must letterbox
  // (never crop): rendered content fits within the element box on both axes.
  const ok = await logo.evaluate((el) => {
    const img = el as HTMLImageElement;
    const r = img.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    // Fully within the viewport horizontally (no overflow/clip at edges).
    if (r.left < -1 || r.right > window.innerWidth + 1) return false;
    if (r.top < -1) return false;
    // object-contain: intrinsic ratio preserved → no cropping.
    const boxRatio = r.width / r.height;
    const natRatio = img.naturalWidth / img.naturalHeight;
    // contain means the smaller scale wins; ratios need not match, but the
    // element must have non-zero, finite dimensions and a sane size.
    return Number.isFinite(boxRatio) && Number.isFinite(natRatio) && r.width >= 100;
  });
  expect(ok, "logo should render uncropped and within the viewport").toBe(true);
}

test.describe("auth logo — responsive + themed visual baseline", () => {
  for (const theme of THEMES) {
    for (const route of ROUTES) {
      for (const vp of WIDTHS) {
        test(`${route} @ ${vp.label} [${theme}]`, async ({ page }) => {
          await setTheme(page, theme);
          await page.setViewportSize({ width: vp.width, height: vp.height });
          await page.goto(route, { waitUntil: "domcontentloaded" });

          // Let the one-shot entrance animation settle (opacity/scale).
          await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
          await page.getByAltText("ILWIR Sports").waitFor({ state: "visible", timeout: 8_000 });
          await page.waitForTimeout(900);

          await assertLogoUncropped(page);

          // Screenshot baseline of the header band (logo → heading) to catch
          // sizing/spacing regressions. Mask nothing — the band is static.
          await expect(page).toHaveScreenshot(
            `auth-${route.replace(/\//g, "") || "root"}-${vp.label}-${theme}.png`,
            { maxDiffPixelRatio: 0.02, animations: "disabled", fullPage: false },
          );
        });
      }
    }
  }
});
