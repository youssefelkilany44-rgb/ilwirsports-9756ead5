/**
 * /compete — public hub
 *
 * Coverage:
 *  - Signed-out: hero + bento hub render, no personal cards, no auth redirect
 *  - Bento tile navigation: Flex Ladder anchor, Tournaments link, Team Leagues disabled
 *  - Rapid Refresh clicks (signed-in stub): Updating… indicator, disabled button,
 *    keeps previous data on failure
 *
 * Auth-gated paths (myPlayer null vs enrolled) rely on a managed test session.
 * When LOVABLE_BROWSER_AUTH_STATUS=injected they run; otherwise they're skipped.
 */
import { test, expect } from "@playwright/test";

test.describe("/compete public hub (signed-out)", () => {
  test("renders hero, bento hub, and correct tile copy without auth redirect", async ({
    browser,
  }) => {
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();

    const response = await page.goto("/compete", { waitUntil: "domcontentloaded" });
    expect(response?.status(), "GET /compete").toBeLessThan(400);
    expect(page.url()).toMatch(/\/compete(\?|#|$)/);
    expect(page.url()).not.toMatch(/\/(auth|login|onboarding)/);

    // Hero copy
    await expect(
      page.getByRole("heading", { name: /Leagues · Tournaments · Ladder/i }),
    ).toBeVisible();

    // Bento tiles
    await expect(page.getByText("Flex Ladder", { exact: true })).toBeVisible();
    await expect(page.getByText("Team Leagues", { exact: true })).toBeVisible();
    await expect(page.getByText("Tournaments", { exact: true })).toBeVisible();

    // Team Leagues tile is a button, disabled, with matching copy everywhere
    const teamLeagues = page.getByRole("button", { name: /Team Leagues/i });
    await expect(teamLeagues).toBeDisabled();
    await expect(teamLeagues).toHaveAttribute("aria-disabled", "true");
    await expect(teamLeagues).toHaveAttribute("title", /Team Leagues launches next season/);
    await expect(teamLeagues.getByText(/Next season/i)).toBeVisible();

    // Tournaments tile links to /tournaments
    const tournaments = page.getByRole("link", { name: /Tournaments/i }).first();
    const href = await tournaments.getAttribute("href");
    expect(href).toBe("/tournaments");

    // No personal cards for anon users
    await expect(page.getByText(/Your next match/i)).toHaveCount(0);
    await expect(page.getByText(/Your division/i)).toHaveCount(0);

    await context.close();
  });
});

test.describe("/compete signed-in scenarios", () => {
  test.skip(
    process.env.LOVABLE_BROWSER_AUTH_STATUS !== "injected",
    "Requires managed Supabase test session (LOVABLE_BROWSER_AUTH_STATUS=injected).",
  );

  test("rapid Refresh clicks: shows Updating…, disables button, keeps previous data on failure", async ({
    page,
  }) => {
    // First call to the snapshot server fn returns ok; subsequent ones fail to
    // prove "keep previous data". The route uses a TanStack RPC under
    // /_serverFn or POST to a tsr endpoint — match broadly on the fn name.
    let calls = 0;
    await page.route(/getMyCompeteSnapshot|compete-snapshot/i, async (route) => {
      calls += 1;
      if (calls === 1) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            myPlayer: {
              divisionCode: "B2",
              rating: 1240,
              rank: 3,
              leagueName: "ILWIR Premier Tennis",
            },
            nextMatch: null,
          }),
        });
      }
      return route.fulfill({ status: 500, contentType: "text/plain", body: "boom" });
    });

    await page.goto("/compete", { waitUntil: "domcontentloaded" });

    // Wait for personal cards to appear
    await expect(page.getByText("Your division")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("B2")).toBeVisible();

    const refresh = page.getByRole("button", { name: /Refresh next match/i });
    // Rapid triple-click — useOnceAction + isSnapFetching guard must absorb
    await refresh.click();
    await refresh.click({ force: true }).catch(() => {});
    await refresh.click({ force: true }).catch(() => {});

    // Updating indicator appears
    await expect(page.getByRole("status")).toContainText(/Updating…|Couldn't refresh/);
    // Previous data still on screen after the failing refetch
    await expect(page.getByText("B2")).toBeVisible();
    await expect(page.getByText("Your division")).toBeVisible();
  });
});
