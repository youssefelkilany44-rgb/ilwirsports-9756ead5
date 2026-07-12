/**
 * Cross-account proof for flex_feed_reactions persistence + sync.
 *
 * Spawns two isolated browser contexts (Alpha + Beta), logs each in as a
 * different pre-seeded test user, exercises the FlexActivityFeed reaction
 * UI on the seeded league's Activity tab, and asserts each side sees the
 * other's reaction. Cleans up the rows it inserted so reruns are
 * idempotent.
 *
 * Selectors are intentionally aria/role-based — no app code changes:
 *   - Tabs use accessible name /activity/i.
 *   - Reaction buttons use aria-label "React with 🔥|👏|💪|🏆".
 *   - Selected state is read via aria-pressed="true".
 *   - The seeded league should have exactly one confirmed match between
 *     Alpha and Beta, so the FIRST activity card is the target.
 *
 * Required env (set as CI secrets, see .github/workflows/e2e-flex.yml):
 *   PLAYWRIGHT_BASE_URL       Deployed preview or staging URL (NOT prod).
 *   E2E_ALPHA_EMAIL/PASSWORD  Alpha test account.
 *   E2E_BETA_EMAIL/PASSWORD   Beta test account.
 *   E2E_SEEDED_LEAGUE_SLUG    /leagues/$slug route param.
 *
 * Both accounts must already be members of the same flex season + division
 * and have one confirmed match producing exactly one FlexActivityFeed row.
 */
import { test, expect, type Page } from "@playwright/test";

const REQUIRED = [
  "E2E_ALPHA_EMAIL",
  "E2E_ALPHA_PASSWORD",
  "E2E_BETA_EMAIL",
  "E2E_BETA_PASSWORD",
  "E2E_SEEDED_LEAGUE_SLUG",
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
    await page
      .getByLabel(/password/i)
      .first()
      .fill(password);
    await page
      .getByRole("button", { name: /sign in|log in/i })
      .first()
      .click();
    await page.waitForURL((url) => !url.pathname.startsWith("/auth"), { timeout: 30_000 });
  }

  // Prefer data-testid (stable across multi-card renders); fall back to aria-label.
  function firstFeedRow(page: Page) {
    return page.locator('[data-testid^="flex-feed-row-"]').first();
  }
  async function reactionBtn(page: Page, emoji: "🔥" | "👏") {
    const row = firstFeedRow(page);
    await row.waitFor({ state: "visible", timeout: 20_000 });
    const testidBtn = row.locator(`[data-testid$="-${emoji}"]`).first();
    if (await testidBtn.count()) return testidBtn;
    return row.getByRole("button", { name: new RegExp(`React with ${emoji}`, "i") }).first();
  }

  async function gotoActivity(page: Page) {
    await page.goto(`/leagues/${env.E2E_SEEDED_LEAGUE_SLUG}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /activity/i }).click();
    await firstFeedRow(page).waitFor({ state: "visible", timeout: 20_000 });
  }

  const fireBtn = (page: Page) => reactionBtn(page, "🔥");
  const clapBtn = (page: Page) => reactionBtn(page, "👏");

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
      await (await fireBtn(pageA)).click();
      await expect(await fireBtn(pageA)).toHaveAttribute("aria-pressed", "true", {
        timeout: 10_000,
      });
      await testInfo.attach("1-alpha-reacted-fire.png", {
        body: await pageA.screenshot(),
        contentType: "image/png",
      });

      // 2) Beta loads feed, sees Alpha's 🔥 reflected in the count
      await gotoActivity(pageB);
      await expect(await fireBtn(pageB)).toContainText(/[1-9]/, { timeout: 15_000 });
      await testInfo.attach("2-beta-sees-alpha-fire.png", {
        body: await pageB.screenshot(),
        contentType: "image/png",
      });

      // 3) Beta reacts 👏
      await (await clapBtn(pageB)).click();
      await expect(await clapBtn(pageB)).toHaveAttribute("aria-pressed", "true", {
        timeout: 10_000,
      });

      // 4) Refresh Alpha, sees Beta's 👏
      await pageA.reload({ waitUntil: "domcontentloaded" });
      await pageA.getByRole("tab", { name: /activity/i }).click();
      await expect(await clapBtn(pageA)).toContainText(/[1-9]/, { timeout: 15_000 });
      await testInfo.attach("3-alpha-sees-beta-clap.png", {
        body: await pageA.screenshot(),
        contentType: "image/png",
      });
    } finally {
      // Cleanup — each user can only delete their own row per RLS.
      try {
        const a = await fireBtn(pageA);
        if ((await a.getAttribute("aria-pressed")) === "true") await a.click({ timeout: 5_000 });
      } catch {
        /* noop */
      }
      try {
        const b = await clapBtn(pageB);
        if ((await b.getAttribute("aria-pressed")) === "true") await b.click({ timeout: 5_000 });
      } catch {
        /* noop */
      }
      await ctxA.close();
      await ctxB.close();
    }
  });
});
