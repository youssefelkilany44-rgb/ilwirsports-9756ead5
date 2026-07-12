import { test, expect } from "@playwright/test";
import { collectHydrationConsoleErrors } from "./_helpers/console-hydration";

const EXPECTED_TABS = ["Home", "Sessions", "Chats", "Clubs", "Deen", "Store", "Profile"];
const NAV_ROUTES = ["/", "/store", "/ask-ilwir", "/connect"];
const VIEWPORTS = [
  { name: "phone-320", width: 320, height: 900 },
  { name: "phone-390", width: 390, height: 900 },
  { name: "desktop", width: 1280, height: 1800 },
] as const;

async function assertSevenTabs(page: import("@playwright/test").Page) {
  const nav = page.locator("[data-bottom-nav]").first();
  await expect(nav).toBeVisible({ timeout: 15_000 });
  const links = nav.getByRole("link");
  await expect(links).toHaveCount(7);

  const labels = await links.evaluateAll((els) =>
    (els as HTMLAnchorElement[]).map((el) =>
      (el.getAttribute("aria-label") || el.textContent || "").trim(),
    ),
  );
  const hrefs = await links.evaluateAll((els) =>
    (els as HTMLAnchorElement[]).map((el) => el.getAttribute("href") || ""),
  );

  expect(labels.map((label) => label.split(" — ")[0])).toEqual(EXPECTED_TABS);
  expect(labels.join(" ")).not.toMatch(/connect/i);
  expect(hrefs.join(" ")).not.toMatch(/connect/i);
}

test.describe("primary bottom navigation", () => {
  for (const viewport of VIEWPORTS) {
    test(`renders exactly seven tabs after hard refresh on ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const probe = collectHydrationConsoleErrors(page);

      for (const route of NAV_ROUTES) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await assertSevenTabs(page);
        await page.reload({ waitUntil: "domcontentloaded" });
        await assertSevenTabs(page);
      }

      probe.stop();
      expect(probe.errors, probe.errors.join("\n")).toEqual([]);
    });
  }

  test("/connect remains reachable from Ask ILWIR CTA, status badge, and footer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto("/ask-ilwir", { waitUntil: "domcontentloaded" });
    await assertSevenTabs(page);

    await page.getByRole("link", { name: /connect to chatgpt or claude/i }).click();
    await page.waitForURL((url) => url.pathname === "/connect");
    await assertSevenTabs(page);

    await page.goto("/ask-ilwir", { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: /open connect to copy the mcp url/i }).click();
    await page.waitForURL((url) => url.pathname === "/connect");
    await assertSevenTabs(page);

    await page.goto("/", { waitUntil: "domcontentloaded" });
    const footerSetupLink = page
      .locator('footer[aria-label="Explore the network"] a[href="/connect"]')
      .first();
    await expect(footerSetupLink).toHaveText(/ask ilwir setup/i);
    await footerSetupLink.scrollIntoViewIfNeeded();
    await footerSetupLink.click();
    await page.waitForURL((url) => url.pathname === "/connect");
    await assertSevenTabs(page);
  });
});
