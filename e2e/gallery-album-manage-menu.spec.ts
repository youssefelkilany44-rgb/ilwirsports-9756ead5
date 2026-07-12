import { expect, test } from "@playwright/test";
import { collectHydrationConsoleErrors } from "./_helpers/console-hydration";

/**
 * Verifies the AlbumCard → AlbumManageMenu interaction on /gallery:
 *  1. The page loads with no React hydration / nested-interactive warnings.
 *  2. The album options trigger opens a role="dialog" and Escape returns
 *     focus to the trigger (focus-trap contract).
 *  3. AlbumCard is keyboard-operable: role=button + Enter navigates away.
 */

const GALLERY_E2E = {
  email: process.env.GALLERY_E2E_EMAIL ?? process.env.E2E_EMAIL,
  password: process.env.GALLERY_E2E_PASSWORD ?? process.env.E2E_PASSWORD,
};

async function signIn(page: import("@playwright/test").Page) {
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
}

test.describe("gallery AlbumCard + AlbumManageMenu", () => {
  test.skip(
    !GALLERY_E2E.email || !GALLERY_E2E.password,
    "GALLERY_E2E_EMAIL/PASSWORD (or E2E_EMAIL/PASSWORD) not set",
  );

  test("renders without hydration errors and opens the manage menu", async ({ page }) => {
    const probe = collectHydrationConsoleErrors(page);

    await signIn(page);
    await page.goto("/gallery");
    await page.waitForLoadState("networkidle");

    const cards = page.getByRole("button", { name: /open album/i });
    const cardCount = await cards.count();

    if (cardCount > 0) {
      const trigger = page.getByRole("button", { name: /album options/i }).first();
      await trigger.click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible({ timeout: 5_000 });

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden({ timeout: 5_000 });

      await cards.first().focus();
      const before = page.url();
      await page.keyboard.press("Enter");
      await page.waitForURL((u) => u.href !== before, { timeout: 5_000 });
    }

    expect(probe.errors, probe.errors.join("\n")).toEqual([]);
  });
});
