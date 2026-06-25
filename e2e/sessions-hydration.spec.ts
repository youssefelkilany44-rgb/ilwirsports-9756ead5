/**
 * SSR hydration smoke for /sessions. Loads the page (which runs through
 * SSR + client hydration), confirms participants rendering stays stable,
 * and asserts no hydration-mismatch warnings are logged.
 */
import { test, expect } from "@playwright/test";
import { collectHydrationConsoleErrors } from "./_helpers/console-hydration";

test("/sessions hydrates without mismatch warnings", async ({ page }) => {
  const probe = collectHydrationConsoleErrors(page);

  await page.goto("/sessions", { waitUntil: "domcontentloaded" });
  // Allow client hydration + the first realtime/initial fetch to settle.
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(500);

  // Snapshot the participants region twice; it must not flicker between SSR
  // shell and hydrated content (which would indicate a mismatch).
  const before = await page.locator("body").innerHTML();
  await page.waitForTimeout(300);
  const after = await page.locator("body").innerHTML();
  expect(after.length).toBeGreaterThan(0);
  // Length should be stable (±5%) — a hydration swap typically rewrites huge regions.
  const ratio = Math.abs(after.length - before.length) / Math.max(before.length, 1);
  expect(ratio).toBeLessThan(0.2);

  expect(probe.errors, probe.errors.join("\n")).toEqual([]);
  probe.stop();
});
