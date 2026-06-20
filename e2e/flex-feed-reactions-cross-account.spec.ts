/**
 * Cross-account proof for flex_feed_reactions persistence + sync.
 *
 * Spawns two isolated browser contexts (Alpha + Beta), logs each in as a
 * different pre-seeded test user, exercises the FlexActivityFeed reaction
 * UI on a pre-seeded match, and asserts each side sees the other's
 * reaction. Cleans up the rows it inserted so reruns are idempotent.
 *
 * Required env (set as CI secrets, see .github/workflows/e2e-flex.yml):
 *   PLAYWRIGHT_BASE_URL       Deployed preview or staging URL (NOT prod).
 *   E2E_ALPHA_EMAIL           Alpha test account email.
 *   E2E_ALPHA_PASSWORD        Alpha test account password.
 *   E2E_BETA_EMAIL            Beta test account email.
 *   E2E_BETA_PASSWORD         Beta test account password.
 *   E2E_SEEDED_LEAGUE_SLUG    Slug or id used in /leagues/$slug route.
 *   E2E_SEEDED_MATCH_ID       Confirmed flex match between the two users.
 *
 * Both accounts must already be members of the same flex season + division
 * and have one confirmed match producing a row in the FlexActivityFeed.
 */
import { test, expect, type Page } from "@playwright/test";

const REQUIRED = [
  "E2E_ALPHA_EMAIL",
  "E2E_ALPHA_PASSWORD",
  "E2E_BETA_EMAIL",
  "E2E_BETA_PASSWORD",
  "E2E_SEEDED_LEAGUE_SLUG",
  "E2E_SEEDED_MATCH_ID",
] as const;

const env = Object.fromEntries(REQUIRED.map((k) => [k, process.env[k] ?? ""])) as Record<
  (typeof REQUIRED)[number],
  string
>;
const missing = REQUIRED.filter((k) => !env[k]);

test.describe("flex feed reactions — cross-account persistence", () => {
  test.skip(missing.length > 0, `Missing required env: ${missing.join(", ")}`);

  async function signIn(page: Page, email: string, password: string) {
    await page.goto("/auth", { waitUntil: "domcontentloaded" });
    await page.getByLabel(/email/i).first().fill(email);
    await page.getByLabel(/password/i).first().fill(password);
    await page.getByRole("button", { name: /sign in|log in/i }).first().click();
    await page.waitForURL((url) => !url.pathname.startsWith("/auth"), { timeout: 30_000 });
  }

  async function gotoActivity(page: Page) {
    await page.goto(`/leagues/${env.E2E_SEEDED_LEAGUE_SLUG}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /activity/i }).click();
    // Wait until the seeded match row is on screen.
    await page
      .locator(`[data-match-id="${env.E2E_SEEDED_MATCH_ID}"]`)
      .first()
      .waitFor({ state: "visible", timeout: 20_000 });
  }

  function reactionBtn(page: Page, emoji: string) {
    return page
      .locator(`[data-match-id="${env.E2E_SEEDED_MATCH_ID}"]`)
      .first()
      .getByRole("button", { name: new RegExp(emoji) });
  }

  test("alpha reacts 🔥, beta reacts 👏, both see each other", async ({ browser }, testInfo) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      await signIn(pageA, env.E2E_ALPHA_EMAIL, env.E2E_ALPHA_PASSWORD);
      await signIn(pageB, env.E2E_BETA_EMAIL, env.E2E_BETA_PASSWORD);

      // 1) Alpha reacts 🔥
      await gotoActivity(pageA);
      await reactionBtn(pageA, "🔥").click();
      await expect(reactionBtn(pageA, "🔥")).toHaveAttribute(
        "data-selected",
        "true",
        { timeout: 10_000 },
      );
      await testInfo.attach("alpha-reacted-fire.png", {
        body: await pageA.screenshot({ fullPage: false }),
        contentType: "image/png",
      });

      // 2) Beta loads feed, sees Alpha's 🔥
      await gotoActivity(pageB);
      await expect(reactionBtn(pageB, "🔥")).toContainText(/[1-9]/, { timeout: 15_000 });
      await testInfo.attach("beta-sees-alpha-fire.png", {
        body: await pageB.screenshot({ fullPage: false }),
        contentType: "image/png",
      });

      // 3) Beta reacts 👏
      await reactionBtn(pageB, "👏").click();
      await expect(reactionBtn(pageB, "👏")).toHaveAttribute(
        "data-selected",
        "true",
        { timeout: 10_000 },
      );

      // 4) Refresh Alpha, see Beta's 👏
      await pageA.reload({ waitUntil: "domcontentloaded" });
      await pageA.getByRole("tab", { name: /activity/i }).click();
      await expect(reactionBtn(pageA, "👏")).toContainText(/[1-9]/, { timeout: 15_000 });
      await testInfo.attach("alpha-sees-beta-clap.png", {
        body: await pageA.screenshot({ fullPage: false }),
        contentType: "image/png",
      });
    } finally {
      // Cleanup: each user removes their own reaction (RLS: own row only).
      try { await reactionBtn(pageA, "🔥").click({ timeout: 5_000 }); } catch { /* noop */ }
      try { await reactionBtn(pageB, "👏").click({ timeout: 5_000 }); } catch { /* noop */ }
      await ctxA.close();
      await ctxB.close();
    }
  });
});
