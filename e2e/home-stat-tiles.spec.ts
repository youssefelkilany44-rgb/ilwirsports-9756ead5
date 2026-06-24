/**
 * Home → Global proof tiles (Sessions / Clubs / MVPs).
 *
 * Confirms on mobile viewport that:
 *  - Every tile is keyboard- and tap-reachable.
 *  - Tap targets clear the 44×44 minimum.
 *  - Tapping each tile navigates to the canonical route.
 *  - No transient `aria-busy="true"` remains after the home feed settles.
 *
 * Unauthenticated rendering is enough — the tiles are public surfaces.
 */
import { test, expect, devices } from "@playwright/test";

test.use({ ...devices["iPhone 14"] });

const EXPECTED = [
  { label: "Sessions", href: "/sessions" },
  { label: "Clubs", href: "/clubs" },
  { label: "MVPs", href: "/leaderboards" },
] as const;

test("home stat tiles: tap targets, navigation, no stuck aria-busy", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const tiles = page.getByTestId("global-proof-tiles");
  await tiles.waitFor({ state: "visible", timeout: 15_000 });
  await page.waitForLoadState("networkidle", { timeout: 12_000 }).catch(() => {});

  for (const { label, href } of EXPECTED) {
    const tile = page.getByTestId(`stat-tile-${label.toLowerCase()}`);
    await expect(tile, `${label} tile`).toBeVisible();

    // Tap-target size — Apple HIG / WCAG 2.5.5 minimum 44×44.
    const box = await tile.boundingBox();
    expect(box, `${label} bounding box`).not.toBeNull();
    expect(box!.width, `${label} width`).toBeGreaterThanOrEqual(44);
    expect(box!.height, `${label} height`).toBeGreaterThanOrEqual(44);

    // After the feed settles, no tile may remain in the loading state.
    await expect(tile).not.toHaveAttribute("aria-busy", "true");

    // aria-label is always present and non-empty.
    const ariaLabel = await tile.getAttribute("aria-label");
    expect(ariaLabel, `${label} aria-label`).toBeTruthy();
  }

  // Tap → navigate. Use tap() to assert hover/active styles don't block the click.
  for (const { label, href } of EXPECTED) {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.getByTestId("global-proof-tiles").waitFor({ state: "visible" });
    const tile = page.getByTestId(`stat-tile-${label.toLowerCase()}`);
    await tile.tap();
    await page.waitForURL((u) => new URL(u).pathname.startsWith(href), { timeout: 10_000 });
    expect(new URL(page.url()).pathname.startsWith(href)).toBe(true);
  }
});

test("home stat tiles are keyboard-focusable with a visible ring", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByTestId("global-proof-tiles").waitFor({ state: "visible", timeout: 15_000 });

  const first = page.getByTestId("stat-tile-sessions");
  await first.focus();
  await expect(first).toBeFocused();

  // focus-visible:ring-2 should add an outline-style box-shadow ring.
  const outline = await first.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { boxShadow: cs.boxShadow, outlineWidth: cs.outlineWidth };
  });
  // Either Tailwind's ring (box-shadow) or a real outline must be present.
  expect(
    outline.boxShadow !== "none" || parseFloat(outline.outlineWidth || "0") > 0,
    `Expected a visible focus ring; got ${JSON.stringify(outline)}`,
  ).toBe(true);
});
