/**
 * Task 2 — Integration: non-host join is rejected while joins_locked is true,
 * and allowed once the host reopens joins.
 *
 * Uses two accounts:
 *   - TEST_HOST_* + TEST_HOST_SESSION_ID (host who owns the session)
 *   - TEST_JOINER_EMAIL / TEST_JOINER_PASSWORD (a non-host user)
 *
 * Flow:
 *   1. Host locks joins from the ManageSessionSheet.
 *   2. In a second browser context, the joiner opens the session and attempts
 *      to join → the join button is disabled or clicking it surfaces the
 *      canonical locked reason.
 *   3. Host reopens joins.
 *   4. Joiner reloads and can trigger the join CTA without a locked toast.
 *
 * Skips when either fixture set is missing.
 */
import { test, expect, type Page } from "@playwright/test";
const LOCKED_JOIN_COPY = /session is locked|joins are locked|joins? locked/i;

const HOST_EMAIL = process.env.TEST_HOST_EMAIL;
const HOST_PASSWORD = process.env.TEST_HOST_PASSWORD;
const SESSION_ID = process.env.TEST_HOST_SESSION_ID;
const JOINER_EMAIL = process.env.TEST_JOINER_EMAIL;
const JOINER_PASSWORD = process.env.TEST_JOINER_PASSWORD;

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/auth");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/(home|discover|sessions)/);
}

async function setLock(hostPage: Page, wantLocked: boolean) {
  await hostPage.goto(`/sessions/${SESSION_ID}`);
  await hostPage.getByRole("button", { name: /manage session/i }).click();
  const row = hostPage.locator('[data-session-lock-button="true"]');
  await expect(row).toBeVisible();
  const text = (await row.innerText()).toLowerCase();
  const isLocked = text.includes("reopen");
  if (isLocked !== wantLocked) {
    await row.click();
    await expect(row).toHaveText(wantLocked ? /reopen joins/i : /lock joins/i, {
      timeout: 10_000,
    });
  }
}

test.describe("session lock — join gating", () => {
  test.skip(
    !HOST_EMAIL || !HOST_PASSWORD || !SESSION_ID || !JOINER_EMAIL || !JOINER_PASSWORD,
    "Requires host + joiner fixtures",
  );

  test("non-host is rejected while locked, allowed after unlock", async ({ browser }) => {
    const hostCtx = await browser.newContext();
    const joinerCtx = await browser.newContext();
    const hostPage = await hostCtx.newPage();
    const joinerPage = await joinerCtx.newPage();

    try {
      await signIn(hostPage, HOST_EMAIL!, HOST_PASSWORD!);
      await signIn(joinerPage, JOINER_EMAIL!, JOINER_PASSWORD!);

      // 1) Host locks.
      await setLock(hostPage, true);

      // 2) Joiner sees the session as locked.
      await joinerPage.goto(`/sessions/${SESSION_ID}`);
      const joinCta = joinerPage.getByRole("button", { name: /join session|request to join/i }).first();
      // Either disabled up-front, or clicking surfaces the canonical locked copy.
      if (await joinCta.isVisible().catch(() => false)) {
        const disabled = await joinCta.isDisabled().catch(() => false);
        if (!disabled) {
          await joinCta.click({ trial: false }).catch(() => {});
        }
      }
      await expect(
        joinerPage.getByText(new RegExp(LOCK_REASONS.locked.join.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")),
      ).toBeVisible({ timeout: 8_000 });

      // 3) Host reopens.
      await setLock(hostPage, false);

      // 4) Joiner refreshes — join CTA is enabled (or clickable without the lock toast).
      await joinerPage.reload();
      const openCta = joinerPage.getByRole("button", { name: /join session|request to join/i }).first();
      await expect(openCta).toBeVisible({ timeout: 8_000 });
      await expect(openCta).toBeEnabled();
    } finally {
      await hostCtx.close();
      await joinerCtx.close();
    }
  });
});
