import { expect, test, type Page } from "@playwright/test";

/**
 * Sessions P3 viewer-state coverage, intentionally READ-ONLY. It never joins,
 * leaves, requests, cancels or edits anything; every test only opens a page
 * and asserts what the viewer sees.
 *
 * Locks the fixes for the Sessions E2E audit P3s:
 * - kicked-user CTA: a host-removed player sees the removed-by-host state,
 *   never a Join CTA that would fail on tap (#315/#319);
 * - invite-required mailto: the invite-required state offers the in-app
 *   access request and never a dead mailto: link (#316);
 * - text size: action-bar hint lines render at >= 12px so they stay legible
 *   and tappable on phones.
 *
 * Run only against production with an explicit base URL and QA fixtures:
 * PLAYWRIGHT_BASE_URL=https://ilwirsports.app \
 * SESSION_VIEWER_QA_EMAIL=... SESSION_VIEWER_QA_PASSWORD=... \
 * SESSION_VIEWER_KICKED_SESSION_ID=<uuid of a QA session the QA user was kicked from> \
 * SESSION_VIEWER_PRIVATE_SESSION_ID=<uuid of a QA private session the QA user cannot see> \
 * npx playwright test e2e/session-viewer-states.spec.ts --project=chromium
 *
 * Credentials are environment-only and never attached to evidence.
 */
const origin = "https://ilwirsports.app";
const enabled = (process.env.PLAYWRIGHT_BASE_URL ?? "").replace(/\/$/, "") === origin;
const qaEmail = process.env.SESSION_VIEWER_QA_EMAIL;
const qaPassword = process.env.SESSION_VIEWER_QA_PASSWORD;
const kickedSessionId = process.env.SESSION_VIEWER_KICKED_SESSION_ID;
const privateSessionId = process.env.SESSION_VIEWER_PRIVATE_SESSION_ID;
const validId = (v: string | undefined) =>
  !!v && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
test.describe("Sessions viewer states — read-only and QA-scoped", () => {
  test.skip(
    !enabled,
    "Set PLAYWRIGHT_BASE_URL=https://ilwirsports.app explicitly; no silent production run.",
  );

  async function signIn(page: Page) {
    await page.goto(`${origin}/login`);
    await page.getByLabel(/email/i).first().fill(qaEmail!);
    await page
      .getByLabel(/password/i)
      .first()
      .fill(qaPassword!);
    await page
      .getByRole("button", { name: /sign in|log in/i })
      .first()
      .click();
    await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  }

  test("kicked player sees the removed-by-host state, not a Join CTA", async ({ page }) => {
    test.skip(
      !qaEmail || !qaPassword || !validId(kickedSessionId),
      "Set SESSION_VIEWER_QA_EMAIL/PASSWORD and SESSION_VIEWER_KICKED_SESSION_ID.",
    );
    await signIn(page);
    const response = await page.goto(`${origin}/sessions/${kickedSessionId}`);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator("main").first()).toBeVisible();
    // The removed state is a disabled control; there must be no actionable
    // join button anywhere on the page for this viewer.
    await expect(page.getByRole("button", { name: /removed by host/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /removed by host/i })).toBeDisabled();
    await expect(page.getByRole("button", { name: /^join( session)?$/i })).toHaveCount(0);
  });

  test("invite-required state uses the in-app access request, never a mailto", async ({ page }) => {
    test.skip(
      !qaEmail || !qaPassword || !validId(privateSessionId),
      "Set SESSION_VIEWER_QA_EMAIL/PASSWORD and SESSION_VIEWER_PRIVATE_SESSION_ID.",
    );
    await signIn(page);
    const response = await page.goto(`${origin}/sessions/${privateSessionId}`);
    expect(response?.status()).toBeLessThan(400);
    // No dead mailto: link may render anywhere in the settled viewer surface.
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
    // The page settles into a real state: either the access-request CTA (when
    // the session is requestable) or the settled private/invite recovery card.
    const requestCta = page.getByRole("button", { name: /request access/i });
    const recovery = page.getByRole("heading", { name: /invite|private/i });
    await expect(requestCta.or(recovery).first()).toBeVisible();
  });

  test("action-bar hint lines render at 12px or larger at 390px", async ({ page }) => {
    test.skip(
      !qaEmail || !qaPassword || !validId(kickedSessionId),
      "Set SESSION_VIEWER_QA_EMAIL/PASSWORD and SESSION_VIEWER_KICKED_SESSION_ID.",
    );
    await signIn(page);
    const response = await page.goto(`${origin}/sessions/${kickedSessionId}`);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.getByRole("button", { name: /removed by host/i })).toBeVisible();
    // Scope to the action-bar hint copy: the note rendered beside the
    // removed-by-host control. Decorative eyebrow/badge labels elsewhere
    // intentionally stay at 10-11px and are not part of this contract.
    const sizes = await page
      .getByRole("button", { name: /removed by host/i })
      .evaluate((button) => {
        const container = button.parentElement;
        if (!container) return [] as number[];
        return Array.from(container.querySelectorAll("span"))
          .filter((el) => (el.textContent ?? "").trim().length > 0)
          .map((el) => parseFloat(getComputedStyle(el).fontSize));
      });
    expect(sizes.length).toBeGreaterThan(0);
    for (const size of sizes) {
      expect(size).toBeGreaterThanOrEqual(12);
    }
  });
});
