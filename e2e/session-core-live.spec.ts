import { expect, test, type Page, type TestInfo } from "@playwright/test";

/**
 * Phase D production smoke, intentionally READ-ONLY. It never creates, joins,
 * cancels or edits a real session; those journeys require an owner-approved QA
 * fixture, cleanup plan, and the release identity/database/sandbox gates first.
 *
 * Run only after the gates pass:
 * PLAYWRIGHT_BASE_URL=https://ilwirsports.app \
 * SESSION_CORE_QA_EMAIL=<owned QA user> SESSION_CORE_QA_PASSWORD=<secret> \
 * SESSION_CORE_QA_PUBLIC_SESSION_ID=<QA-owned public UUID> \
 * npx playwright test e2e/session-core-live.spec.ts --project=chromium
 *
 * Playwright makes a fresh isolated context for each test. Service workers are
 * blocked so prior cached assets cannot masquerade as the published build.
 * Credentials are environment-only and never attached to evidence.
 */
const origin = "https://ilwirsports.app";
const enabled = (process.env.PLAYWRIGHT_BASE_URL ?? "").replace(/\/$/, "") === origin;
const qaEmail = process.env.SESSION_CORE_QA_EMAIL;
const qaPassword = process.env.SESSION_CORE_QA_PASSWORD;
const qaSessionId = process.env.SESSION_CORE_QA_PUBLIC_SESSION_ID;
const validQaId =
  !!qaSessionId && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(qaSessionId);

test.use({ viewport: { width: 375, height: 812 }, serviceWorkers: "block" });
test.describe("Phase D sessions live — read-only and QA-scoped", () => {
  test.skip(
    !enabled,
    "Set PLAYWRIGHT_BASE_URL=https://ilwirsports.app explicitly; no silent production run.",
  );

  async function observe(page: Page, info: TestInfo, label: string) {
    const events: Array<{ kind: string; path: string; detail?: string }> = [];
    const safePath = (value: string) => {
      try {
        const u = new URL(value);
        return `${u.origin}${u.pathname}`;
      } catch {
        return "[invalid URL]";
      }
    };
    page.on("console", (message) => {
      if (message.type() === "error")
        events.push({
          kind: "console-error",
          path: safePath(page.url()),
          detail: message.text().slice(0, 180),
        });
    });
    page.on("requestfailed", (request) => {
      events.push({
        kind: "request-failed",
        path: safePath(request.url()),
        detail: request.failure()?.errorText?.slice(0, 120),
      });
    });
    page.on("response", (response) => {
      if (response.status() >= 500 && new URL(response.url()).origin === origin)
        events.push({ kind: `http-${response.status()}`, path: safePath(response.url()) });
    });
    return async () => {
      const geometry = await page.evaluate(() => ({
        viewport: innerWidth,
        pageWidth: document.documentElement.scrollWidth,
        serviceWorkers: navigator.serviceWorker?.controller ? 1 : 0,
      }));
      await info.attach(`${label}-dom-network.json`, {
        body: Buffer.from(JSON.stringify({ url: safePath(page.url()), geometry, events }, null, 2)),
        contentType: "application/json",
      });
      await info.attach(`${label}-375.png`, {
        body: await page.screenshot({ fullPage: true }),
        contentType: "image/png",
      });
      expect(geometry.serviceWorkers).toBe(0);
      expect(geometry.pageWidth).toBeLessThanOrEqual(geometry.viewport + 1);
      expect(events.filter((e) => e.kind.startsWith("http-5"))).toEqual([]);
    };
  }

  test("guest can read the public sessions discovery without a fatal shell", async ({
    page,
  }, info) => {
    const finish = await observe(page, info, "guest-sessions");
    const response = await page.goto(`${origin}/sessions`);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator("main").first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/something went wrong|application error/i);
    await finish();
  });

  test("guest session detail does not render the host's private payment QR", async ({
    page,
  }, info) => {
    test.skip(!validQaId, "Set SESSION_CORE_QA_PUBLIC_SESSION_ID to an owned public fixture UUID.");
    const finish = await observe(page, info, "guest-detail");
    const response = await page.goto(`${origin}/sessions/${qaSessionId}`);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator("main").first()).toBeVisible();
    await expect(page.locator('img[src*="/manual-payments/"]')).toHaveCount(0);
    await finish();
  });

  test("owned QA user signs in and reads the fixture session without any mutation", async ({
    page,
  }, info) => {
    test.skip(
      !qaEmail || !qaPassword || !validQaId,
      "Set QA-only email, password, and public session UUID as environment variables.",
    );
    const finish = await observe(page, info, "qa-detail");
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
    const response = await page.goto(`${origin}/sessions/${qaSessionId}`);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator("main").first()).toBeVisible();
    await finish();
  });
});
