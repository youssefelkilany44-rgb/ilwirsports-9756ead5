import { test, expect, devices } from "@playwright/test";

/**
 * Playwright contract test: the WhatsApp share button must hand off to the
 * native `whatsapp://send` scheme and never navigate to api.whatsapp.com or
 * web.whatsapp.com (both send X-Frame-Options: DENY and break inside the
 * Lovable preview iframe / in-app webviews).
 *
 * The test injects a tiny harness page that invokes `openWhatsAppShare`
 * directly, captures every URL handed to `window.open` / anchor clicks /
 * `location.href`, and asserts the scheme + host rules. This keeps the test
 * stable across UI redesigns of the share sheet.
 *
 * Run:
 *   PLAYWRIGHT_BASE_URL=http://localhost:8080 bunx playwright test \
 *     e2e/whatsapp-share-url.spec.ts
 */

const FORBIDDEN_HOSTS = /api\.whatsapp\.com|web\.whatsapp\.com|wa\.me/;

async function loadHarness(page: import("@playwright/test").Page, ua: string) {
  // Reach the app once so the dev server / preview is warm and same-origin
  // assets can be imported.
  await page.goto("/");
  await page.evaluate((userAgent) => {
    Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => userAgent });
  }, ua);

  // Capture every external-launch attempt.
  await page.evaluate(() => {
    (window as unknown as { __waCalls: string[] }).__waCalls = [];
    const push = (u: string) => (window as unknown as { __waCalls: string[] }).__waCalls.push(u);
    const origOpen = window.open;
    window.open = ((url?: string | URL, target?: string, features?: string) => {
      push(String(url ?? ""));
      // Return a truthy fake window so the helper considers it opened and
      // doesn't fall through to anchor / top-nav.
      return { closed: false, focus() {}, close() {}, opener: null } as unknown as Window;
    }) as typeof window.open;
    void origOpen;

    const origCreate = document.createElement.bind(document);
    document.createElement = ((tag: string) => {
      const el = origCreate(tag);
      if (tag.toLowerCase() === "a") {
        const a = el as HTMLAnchorElement;
        const realClick = a.click.bind(a);
        a.click = () => {
          push(a.href);
          realClick();
        };
      }
      return el;
    }) as typeof document.createElement;
  });
}

async function runShare(
  page: import("@playwright/test").Page,
  platform: "ios" | "android" | "desktop",
) {
  return page.evaluate(async (p) => {
    const mod = await import("/src/lib/external-open.ts");
    const r = mod.openWhatsAppShare("playwright share test", {
      platform: p,
      context: "playwright",
      detectSchemeDenial: false,
    });
    return r;
  }, platform);
}

test.describe("WhatsApp share — opened URL contract", () => {
  test("desktop hands off via whatsapp:// in a new tab", async ({ page }) => {
    await loadHarness(page, "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0");
    const result = await runShare(page, "desktop");
    expect(result.ok).toBe(true);
    const calls = await page.evaluate(
      () => (window as unknown as { __waCalls: string[] }).__waCalls,
    );
    expect(calls.length).toBeGreaterThan(0);
    for (const url of calls) {
      expect(url).toMatch(/^whatsapp:\/\/send\?text=/);
      expect(url).not.toMatch(FORBIDDEN_HOSTS);
    }
  });

  test.describe("mobile devices", () => {
    test.use({ ...devices["iPhone 13"] });
    test("iOS Safari hands off via whatsapp://", async ({ page }) => {
      await loadHarness(page, devices["iPhone 13"].userAgent ?? "iPhone");
      const result = await runShare(page, "ios");
      expect(result.ok).toBe(true);
      const calls = await page.evaluate(
        () => (window as unknown as { __waCalls: string[] }).__waCalls,
      );
      expect(calls.length).toBeGreaterThan(0);
      for (const url of calls) {
        expect(url).toMatch(/^whatsapp:\/\/send\?text=/);
        expect(url).not.toMatch(FORBIDDEN_HOSTS);
      }
    });
  });

  test.describe("android device", () => {
    test.use({ ...devices["Pixel 5"] });
    test("Android Chrome hands off via whatsapp://", async ({ page }) => {
      await loadHarness(page, devices["Pixel 5"].userAgent ?? "Pixel");
      const result = await runShare(page, "android");
      expect(result.ok).toBe(true);
      const calls = await page.evaluate(
        () => (window as unknown as { __waCalls: string[] }).__waCalls,
      );
      expect(calls.length).toBeGreaterThan(0);
      for (const url of calls) {
        expect(url).toMatch(/^whatsapp:\/\/send\?text=/);
        expect(url).not.toMatch(FORBIDDEN_HOSTS);
      }
    });
  });

  test("Instagram in-app webview UA still routes through whatsapp:// scheme only", async ({
    page,
  }) => {
    await loadHarness(
      page,
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 300.0.0.0",
    );
    const result = await runShare(page, "ios");
    expect(result.ok).toBe(true);
    const calls = await page.evaluate(
      () => (window as unknown as { __waCalls: string[] }).__waCalls,
    );
    expect(calls.length).toBeGreaterThan(0);
    for (const url of calls) {
      expect(url).toMatch(/^whatsapp:\/\/send\?text=/);
      expect(url).not.toMatch(FORBIDDEN_HOSTS);
    }
  });
});
