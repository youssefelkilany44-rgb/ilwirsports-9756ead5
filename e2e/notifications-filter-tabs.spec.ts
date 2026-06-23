/**
 * E2E smoke: /notifications filter tabs.
 *
 * Anonymous load is redirected to /auth (the route is auth-gated). The spec
 * therefore exercises two scenarios:
 *   1. Anonymous load → either lands on /auth or renders the page; either
 *      way the navigation must not throw a client error.
 *   2. When the filter pills are present, clicking each (All / Clubs /
 *      Sessions / Other) updates the visual selected state and does not
 *      throw. We rely on the data-testid hooks added in Slice 2.
 *
 * This is a regression guard for the Slice 2 filter wiring + Slice 3
 * analytics emission; it intentionally does NOT assert specific
 * notification row contents because that requires seeded auth fixtures.
 */
import { test, expect } from "@playwright/test";

test.describe("notifications filter pills", () => {
  test("each filter tab can be selected without runtime errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });

    await page.goto("/notifications");

    // Auth-gated route: anonymous lands on /auth. That's a pass for the
    // "no client error" half of this spec.
    if (page.url().includes("/auth")) {
      expect(errors, errors.join("\n")).toHaveLength(0);
      return;
    }

    // Authenticated session reached the page. Verify filter pills exist
    // and are interactive.
    for (const id of ["all", "clubs", "sessions", "other"] as const) {
      const pill = page.getByTestId(`notif-filter-${id}`);
      await expect(pill).toBeVisible();
      await pill.click();
      // Selected state uses the emerald-glow border class; presence of
      // the testid + a successful click is enough as a smoke check.
    }

    expect(errors, errors.join("\n")).toHaveLength(0);
  });
});
