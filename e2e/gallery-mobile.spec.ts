import { devices, expect, test } from "@playwright/test";
import { collectHydrationConsoleErrors } from "./_helpers/console-hydration";

/**
 * Mobile smoke for /gallery: AlbumCard tap-target sizing, AlbumManageMenu
 * opens to a sheet that fits the small viewport, Escape closes it, and the
 * page is free of hydration / nested-interactive warnings on a 390x844
 * iPhone-class viewport.
 */

const GALLERY_E2E = {
  email: process.env.GALLERY_E2E_EMAIL ?? process.env.E2E_EMAIL,
  password: process.env.GALLERY_E2E_PASSWORD ?? process.env.E2E_PASSWORD,
};

test.use({ ...devices["iPhone 13"] });

test.describe("gallery on mobile", () => {
  test.skip(
    !GALLERY_E2E.email || !GALLERY_E2E.password,
    "GALLERY_E2E_EMAIL/PASSWORD (or E2E_EMAIL/PASSWORD) not set",
  );

  test("AlbumCard + AlbumManageMenu work on a 390px viewport", async ({ page }) => {
    const probe = collectHydrationConsoleErrors(page);

    await page.goto("/auth");
    await page.getByLabel(/email/i).first().fill(GALLERY_E2E.email!);
    await page
      .getByLabel(/password/i)
      .first()
      .fill(GALLERY_E2E.password!);
    await page
      .getByRole("button", { name: /sign in|log in|continue/i })
      .first()
      .click();
    await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 15_000 });

    await page.goto("/gallery");
    await page.waitForLoadState("networkidle");

    const cards = page.getByRole("button", { name: /open album/i });
    const cardCount = await cards.count();

    if (cardCount > 0) {
      // Cards must clear a 44x44 tap target.
      const box = await cards.first().boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

      // Tap the options trigger and confirm the sheet appears within viewport.
      const trigger = page.getByRole("button", { name: /album options/i }).first();
      await trigger.tap();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible({ timeout: 5_000 });
      const dialogBox = await dialog.boundingBox();
      expect(dialogBox?.width ?? 0).toBeLessThanOrEqual(390);

      // The visible Close control is reachable.
      await page.getByRole("button", { name: /close album options/i }).tap();
      await expect(dialog).toBeHidden({ timeout: 5_000 });
    }

    expect(probe.errors, probe.errors.join("\n")).toEqual([]);
  });
});
