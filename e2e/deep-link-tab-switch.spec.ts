/**
 * E2E: from each deep-link landing path (session / invite / club), the
 * bottom-tab switcher must perform soft SPA navigation only — no full page
 * reloads and no browser-level redirects (e.g. `window.location.assign`).
 *
 * We cannot script the OAuth login here, so the test runs as an unauth user.
 * The deep-link routes either:
 *   - render their landing UI and stash a deferred deep link (invite/session),
 *     OR
 *   - redirect once to /login with a `?redirect=` param (clubs detail).
 * In both cases, after the SPA settles, tapping a bottom-nav tab must NOT
 * cause a full document navigation.
 *
 * Detection:
 *   - We tag `window.__pageLoadId` on every load. A hard reload re-runs the
 *     init script and produces a new id. If the id is unchanged after a tab
 *     click, the navigation was soft.
 *   - We also assert no main-frame `framenavigated` events fire with a
 *     fresh document during the tab click window.
 */
import { test, expect, type Page } from "@playwright/test";

const DEEP_LINKS = [
  { name: "session", path: "/session/friday-futsal-kl" },
  { name: "invite", path: "/invite/A7K9QX-V8M3K2" },
  { name: "club", path: "/clubs/kl-united" },
] as const;

const TABS = ["/sessions", "/clubs", "/chats", "/profile", "/"] as const;

async function tagPageLoad(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __pageLoadId?: string }).__pageLoadId =
      `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  });
}

async function getLoadId(page: Page): Promise<string | undefined> {
  return await page.evaluate(
    () => (window as unknown as { __pageLoadId?: string }).__pageLoadId,
  );
}

test.describe("deep-link landing → bottom-tab switching (no hard reloads)", () => {
  for (const link of DEEP_LINKS) {
    test(`${link.name} deep link allows soft tab switching with no full reloads`, async ({
      page,
    }) => {
      await tagPageLoad(page);

      // Track every full document navigation in the main frame after the
      // initial load. Any of these would indicate a hard reload.
      const hardNavs: string[] = [];
      let initialLoadSeen = false;
      page.on("framenavigated", (frame) => {
        if (frame !== page.mainFrame()) return;
        if (!initialLoadSeen) {
          initialLoadSeen = true;
          return;
        }
        hardNavs.push(frame.url());
      });

      await page.goto(link.path, { waitUntil: "domcontentloaded" });
      // Let the SPA settle (auth gate, deferred deep-link stash, redirect).
      await page.waitForLoadState("networkidle").catch(() => undefined);

      const startLoadId = await getLoadId(page);
      expect(startLoadId, "page should have a load tag after deep-link landing").toBeTruthy();

      // Snapshot the URL the SPA settled on (may be /login?redirect=...).
      const settledUrl = page.url();

      // Reset the hard-nav tracker — we only care about post-landing reloads.
      hardNavs.length = 0;

      for (const tab of TABS) {
        const tabLink = page.locator(`a[href="${tab}"], a[href^="${tab}?"]`).first();
        // Bottom-nav may not be visible on /login (gated by auth). Skip if so.
        if (!(await tabLink.isVisible().catch(() => false))) continue;

        await tabLink.click().catch(() => undefined);
        // Brief settle window so any errant location.assign would fire.
        await page.waitForTimeout(250);

        const loadIdNow = await getLoadId(page);
        expect(
          loadIdNow,
          `tab ${tab}: page load id changed → hard reload happened (was ${settledUrl})`,
        ).toBe(startLoadId);
      }

      expect(
        hardNavs,
        "no full-document navigations should occur while switching tabs",
      ).toHaveLength(0);
    });
  }
});
