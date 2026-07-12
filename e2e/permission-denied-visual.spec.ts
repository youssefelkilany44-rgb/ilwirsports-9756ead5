import { test, expect, devices } from "@playwright/test";

/**
 * Visual regression — screenshot the four PermissionDeniedView variants on
 * both mobile and desktop viewports. Snapshots live under
 * `e2e/__screenshots__/permission-denied-visual.spec.ts/`.
 *
 * The page mounts a tiny harness route (`/dev/permission-denied?intent=...`)
 * that renders the component with a deterministic error. If that route
 * doesn't exist in the current build, skip rather than fail.
 */

const VARIANTS = [
  { intent: "denied", heading: /access denied/i },
  { intent: "join-club", heading: /members only/i },
  { intent: "host-only", heading: /host only/i },
  { intent: "login", heading: /sign in required/i },
] as const;

const VIEWPORTS = [
  { name: "mobile", size: devices["iPhone 13"].viewport },
  { name: "desktop", size: { width: 1280, height: 800 } },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(`PermissionDeniedView @ ${vp.name}`, () => {
    test.use({ viewport: vp.size });

    for (const v of VARIANTS) {
      test(`${v.intent}`, async ({ page }) => {
        const resp = await page.goto(`/dev/permission-denied?intent=${v.intent}`);
        if (!resp || resp.status() >= 400) test.skip(true, "harness route not present");

        const card = page.getByTestId("permission-denied-view");
        await expect(card).toBeVisible({ timeout: 8000 });
        await expect(card.getByRole("heading")).toHaveText(v.heading);

        // Stabilize: hide any caret/blink, then snapshot the card only.
        await page.addStyleTag({
          content:
            "*{caret-color:transparent!important;transition:none!important;animation:none!important}",
        });
        await expect(card).toHaveScreenshot(`${v.intent}-${vp.name}.png`, {
          maxDiffPixelRatio: 0.01,
          animations: "disabled",
        });
      });
    }
  });
}
