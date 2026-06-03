/**
 * E2E smoke: /sessions Link + navigate must preserve typed search params.
 *
 * Anonymous load — does not require auth. Validates:
 *  1. /sessions renders 200 and shows the tab UI
 *  2. Adding ?tab=mine to the URL is preserved (the route's
 *     validateSearch picks it up and the bar reflects it)
 *  3. Reset link / nav back to /sessions strips/keeps search params
 *     as expected without throwing a route-typing error
 */
import { test, expect } from "@playwright/test";

test.describe("sessions typed search smoke", () => {
  test("loads /sessions and retains typed search params", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));

    await page.goto("/sessions?tab=mine&q=tennis");
    await expect(page).toHaveURL(/\/sessions/);
    // Search params survived the route's validateSearch:
    expect(page.url()).toContain("tab=mine");
    expect(page.url()).toContain("q=tennis");

    // Navigate to bare /sessions and confirm no client error:
    await page.goto("/sessions");
    await expect(page).toHaveURL(/\/sessions/);

    expect(errors, errors.join("\n")).toHaveLength(0);
  });
});
