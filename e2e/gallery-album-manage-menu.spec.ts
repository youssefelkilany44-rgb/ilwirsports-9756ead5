import { expect, test, type ConsoleMessage } from "@playwright/test";

/**
 * Verifies the AlbumCard → AlbumManageMenu interaction on /gallery:
 *  1. The page loads with no React hydration errors / nested-button
 *     warnings (the original failure mode this fix targets).
 *  2. Pressing the album options trigger opens the menu without throwing
 *     a console error.
 *  3. AlbumCard is keyboard-operable: it exposes role=button and the
 *     Enter key navigates into the album detail route.
 *
 * Skipped automatically when no test account is configured because /gallery
 * lives under the _authenticated layout.
 */

const GALLERY_E2E = {
  email: process.env.GALLERY_E2E_EMAIL ?? process.env.E2E_EMAIL,
  password: process.env.GALLERY_E2E_PASSWORD ?? process.env.E2E_PASSWORD,
};

const HYDRATION_PATTERNS = [
  /cannot be a descendant of/i,
  /cannot contain a nested/i,
  /hydration/i,
  /Warning:.*<button>/i,
];

async function signIn(page: import("@playwright/test").Page) {
  await page.goto("/auth");
  await page.getByLabel(/email/i).first().fill(GALLERY_E2E.email!);
  await page.getByLabel(/password/i).first().fill(GALLERY_E2E.password!);
  await page.getByRole("button", { name: /sign in|log in|continue/i }).first().click();
  await page.waitForURL((u) => !u.pathname.startsWith("/auth"), { timeout: 15_000 });
}

test.describe("gallery AlbumCard + AlbumManageMenu", () => {
  test.skip(
    !GALLERY_E2E.email || !GALLERY_E2E.password,
    "GALLERY_E2E_EMAIL/PASSWORD (or E2E_EMAIL/PASSWORD) not set",
  );

  test("renders without hydration errors and opens the manage menu", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg: ConsoleMessage) => {
      if (msg.type() !== "error" && msg.type() !== "warning") return;
      const text = msg.text();
      if (HYDRATION_PATTERNS.some((re) => re.test(text))) errors.push(text);
    });

    await signIn(page);
    await page.goto("/gallery");
    await page.waitForLoadState("networkidle");

    // Sanity: AlbumCard is rendered as role=button (after the motion.div fix).
    const cards = page.getByRole("button", { name: /album|memory|gallery/i });
    // It's fine if the user has zero albums — then we exit early but still
    // assert the page itself is hydration-clean.
    const cardCount = await cards.count();

    if (cardCount > 0) {
      // Open the manage menu — its trigger has aria-label="Album options".
      const trigger = page.getByRole("button", { name: /album options/i }).first();
      await trigger.click();
      await expect(page.getByText(/rename album|manage memory|visibility/i).first())
        .toBeVisible({ timeout: 5_000 });

      // Close it again with Escape so we don't leave overlays open.
      await page.keyboard.press("Escape");

      // Keyboard operability: focus the first card and press Enter to
      // navigate. We don't assert the exact URL (album ids vary) — only
      // that the path changes away from /gallery, proving onClick fired.
      await cards.first().focus();
      const before = page.url();
      await page.keyboard.press("Enter");
      await page.waitForURL((u) => u.href !== before, { timeout: 5_000 });
    }

    expect(errors, errors.join("\n")).toEqual([]);
  });
});
