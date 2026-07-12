import { test, expect, type Page } from "@playwright/test";

/**
 * PWA install-prompt gating.
 *
 * These tests only exercise the client-side gating layer of `usePwaInstall`
 * (platform detection, standalone check, cooldown, silenced, session count).
 * They do NOT exercise the real `beforeinstallprompt` event — that's controlled
 * by the browser and cannot be reliably simulated headlessly.
 *
 * Strategy: seed localStorage to control admin config + persisted dismissal
 * state BEFORE the app boots, then open the app, simulate engagement, and
 * verify the install sheet appears (or does not).
 */

const PWA_LS = "ilwir.pwa.install.v1";
const PWA_SESSIONS_KEY = "ilwir.pwa.session.count";

type Seed = {
  installed?: boolean;
  silenced?: boolean;
  dismissedAt?: number;
  sessions?: number;
};

async function seedClient(page: Page, seed: Seed) {
  await page.addInitScript(
    ({ pwaLs, sessionsKey, seed }) => {
      try {
        const persist: Record<string, unknown> = {};
        if (seed.installed) persist.installed = true;
        if (seed.silenced) persist.silenced = true;
        if (typeof seed.dismissedAt === "number") persist.dismissedAt = seed.dismissedAt;
        localStorage.setItem(pwaLs, JSON.stringify(persist));
        if (typeof seed.sessions === "number") {
          localStorage.setItem(sessionsKey, String(seed.sessions));
        }
      } catch {
        /* noop */
      }
    },
    { pwaLs: PWA_LS, sessionsKey: PWA_SESSIONS_KEY, seed },
  );
}

async function engage(page: Page) {
  // The hook waits for a user interaction before showing.
  await page.mouse.move(50, 50);
  await page.mouse.click(50, 50);
}

const SHEET = 'role=dialog[name="Install ILWIR SPORTS"]';

test.describe("PWA install prompt — gating", () => {
  test.beforeEach(async ({ page }) => {
    // Always have plenty of sessions so min_sessions never blocks unless we say so.
    await seedClient(page, { sessions: 99 });
  });

  test("Android Chrome — eligible user sees install sheet after engagement", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "Needs Chromium for UA override");
    await page.context().setExtraHTTPHeaders({});
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", {
        get: () =>
          "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36",
      });
    });
    await page.goto("/");
    await engage(page);
    await expect(page.locator(SHEET)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Install now", { exact: false })).toBeVisible();
  });

  test("iOS Safari — eligible user sees Add to Home Screen guide", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", {
        get: () =>
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      });
    });
    await page.goto("/");
    await engage(page);
    await expect(page.locator(SHEET)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Add to Home Screen", { exact: false })).toBeVisible();
  });

  test("already installed (standalone) — sheet must NOT appear", async ({ page }) => {
    await page.addInitScript(() => {
      const orig = window.matchMedia.bind(window);
      window.matchMedia = (q: string) => {
        if (q.includes("standalone")) {
          return {
            matches: true,
            media: q,
            onchange: null,
            addListener() {},
            removeListener() {},
            addEventListener() {},
            removeEventListener() {},
            dispatchEvent: () => false,
          } as any;
        }
        return orig(q);
      };
    });
    await page.goto("/");
    await engage(page);
    await page.waitForTimeout(6000);
    await expect(page.locator(SHEET)).toHaveCount(0);
  });

  test("silenced (don't show again) — sheet must NOT appear", async ({ page }) => {
    await seedClient(page, { sessions: 99, silenced: true });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", {
        get: () =>
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      });
    });
    await page.goto("/");
    await engage(page);
    await page.waitForTimeout(6000);
    await expect(page.locator(SHEET)).toHaveCount(0);
  });

  test("recently dismissed — within cooldown, no sheet", async ({ page }) => {
    await seedClient(page, { sessions: 99, dismissedAt: Date.now() - 60_000 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", {
        get: () =>
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      });
    });
    await page.goto("/");
    await engage(page);
    await page.waitForTimeout(6000);
    await expect(page.locator(SHEET)).toHaveCount(0);
  });

  test("desktop browser — no install prompt (mobile-only)", async ({ page }) => {
    await page.goto("/");
    await engage(page);
    await page.waitForTimeout(6000);
    await expect(page.locator(SHEET)).toHaveCount(0);
  });

  test("low session count — no prompt until engagement threshold met", async ({ page }) => {
    await seedClient(page, { sessions: 0 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", {
        get: () =>
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      });
    });
    await page.goto("/");
    await engage(page);
    await page.waitForTimeout(6000);
    await expect(page.locator(SHEET)).toHaveCount(0);
  });

  test("no engagement — sheet must NOT appear (anti-spam)", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", {
        get: () =>
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      });
    });
    await page.goto("/");
    // Do NOT call engage()
    await page.waitForTimeout(6000);
    await expect(page.locator(SHEET)).toHaveCount(0);
  });
});
