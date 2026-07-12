/**
 * Match lifecycle — MVP award, achievement unlock, cancelled-chat protection.
 *
 * These cases are intentionally written as `test.fail()` (red tests) until
 * the C-3 / C-4 / H-2 fixes ship. CI will flip them green automatically.
 *
 * Requires the same E2E_HOST_/PLAYER_ credentials as match-lifecycle.spec.ts
 * and assumes a session was created and the player joined + attended.
 */
import { test, expect, type Page } from "@playwright/test";

const HOST_EMAIL = process.env.E2E_HOST_EMAIL;
const HOST_PASSWORD = process.env.E2E_HOST_PASSWORD;
const PLAYER_EMAIL = process.env.E2E_PLAYER_EMAIL;
const PLAYER_PASSWORD = process.env.E2E_PLAYER_PASSWORD;

const haveCreds = HOST_EMAIL && HOST_PASSWORD && PLAYER_EMAIL && PLAYER_PASSWORD;
test.skip(!haveCreds, "E2E_HOST_/PLAYER_ creds not configured");

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByPlaceholder(/email/i).fill(email);
  await page.getByPlaceholder(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in|log in|continue/i }).click();
  await expect(page).not.toHaveURL(/\/login(\?|$)/, { timeout: 15_000 });
}

async function tryClick(page: Page, name: RegExp): Promise<boolean> {
  const btn = page.getByRole("button", { name }).first();
  if (await btn.isVisible().catch(() => false)) {
    await btn.click();
    return true;
  }
  const link = page.getByRole("link", { name }).first();
  if (await link.isVisible().catch(() => false)) {
    await link.click();
    return true;
  }
  return false;
}

test.describe("Match lifecycle — extended (MVP, achievements, cancelled chat)", () => {
  // C-3 + C-4: MVP awarded to a QR-attended player should unlock an achievement
  // and grant XP. Will flip green when checkInWithQr sets attended_at and the
  // achievements trigger fires on session_mvp_awards insert.
  test.fail(
    "host awards MVP to a QR-attended player and achievement unlocks",
    async ({ browser }) => {
      const hostCtx = await browser.newContext();
      const host = await hostCtx.newPage();
      const playerCtx = await browser.newContext();
      const player = await playerCtx.newPage();

      await login(host, HOST_EMAIL!, HOST_PASSWORD!);
      await login(player, PLAYER_EMAIL!, PLAYER_PASSWORD!);

      await host.goto("/sessions");
      await tryClick(host, /complete|finish|end session/i);
      const mvpOpen = await tryClick(host, /mvp|player of the match/i);
      expect(mvpOpen, "MVP CTA must be reachable").toBe(true);
      await tryClick(host, /award|confirm|select/i);

      // Player should see achievement unlock toast or row.
      await player.goto("/profile/achievements").catch(() => {});
      await expect(
        player.getByText(/mvp|achievement unlocked|player of the match/i).first(),
      ).toBeVisible({ timeout: 15_000 });
    },
  );

  // H-2: After a session is cancelled, the chat box must reject writes
  // (RLS denial). UI should disable the composer; if it doesn't, the
  // network call must surface an error and the message must NOT appear.
  test.fail("cancelled session: chat composer rejects new messages", async ({ browser }) => {
    const hostCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const playerCtx = await browser.newContext();
    const player = await playerCtx.newPage();

    await login(host, HOST_EMAIL!, HOST_PASSWORD!);
    await login(player, PLAYER_EMAIL!, PLAYER_PASSWORD!);

    await host.goto("/sessions");
    // Open a session host owns and cancel it.
    await tryClick(host, /cancel session|cancel match/i);
    await tryClick(host, /confirm|yes, cancel/i);

    // Player attempts to send a chat message — must fail.
    const composer = player.getByPlaceholder(/message|say something/i).first();
    if (await composer.isVisible().catch(() => false)) {
      const stamp = `blocked-${Date.now()}`;
      await composer.fill(stamp);
      await player.keyboard.press("Enter");
      // Message must NOT render after a brief wait.
      await player.waitForTimeout(2000);
      await expect(player.getByText(stamp)).toHaveCount(0);
    } else {
      // Composer hidden = pass condition; force the test to fail-as-pending
      // until both UI gating + RLS denial are in place.
      throw new Error("composer hidden — confirm RLS denial separately");
    }
  });

  // C-5: completeSession produces a recap row and a system chat message.
  test.fail("session completion produces recap + system message", async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await login(page, HOST_EMAIL!, HOST_PASSWORD!);
    await page.goto("/sessions");
    await tryClick(page, /complete|finish|end session/i);
    await expect(page.getByText(/recap|session completed|match finished/i).first()).toBeVisible({
      timeout: 10_000,
    });
  });
});
