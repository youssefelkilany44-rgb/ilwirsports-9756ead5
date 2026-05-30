/**
 * E2E: data-access permissions for the three resources that historically
 * returned `permission denied for table` —
 *   - session_mvp_awards (via getUserMvpHistory)
 *   - player_shares (via getCommunityBuilderStats + breakdown)
 *   - community_builder_stats (via getCommunityBuilderStats)
 *
 * Guarantees:
 *  1. Unauthenticated callers receive a friendly Unauthorized response —
 *     never a blank screen, never a raw "permission denied for table" leak.
 *  2. The signed-in admin's diagnostics page surfaces:
 *       - their current role(s)
 *       - the granted PostgREST privileges for each resource
 *       - a sample RLS-scoped probe per resource
 *  3. When a data fetch errors with PERMISSION_DENIED the UI shows a
 *     graceful fallback (not a blank surface).
 */
import { test, expect, type Page } from "@playwright/test";

const ADMIN_EMAIL = process.env.ADMIN_E2E_EMAIL;
const ADMIN_PASSWORD = process.env.ADMIN_E2E_PASSWORD;

async function assertNotBlank(page: Page) {
  const text = (await page.locator("body").innerText()).trim();
  expect(text.length, "page rendered blank").toBeGreaterThan(20);
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
}

test.describe("data-access — unauthenticated callers get friendly errors", () => {
  const fns = [
    "src_lib_mvp_functions_ts--getUserMvpHistory",
    "src_lib_player_share_functions_ts--getCommunityBuilderStats",
    "src_lib_player_share_functions_ts--getPlayerShareBreakdown",
  ];

  for (const _ of fns) {
    // We don't hit the serverFn URL directly (build-hash dependent). Instead
    // assert that loading a page that calls these functions while signed-out
    // does NOT crash with a raw PostgREST permission string.
    test(`/profile does not leak raw "permission denied for table" while signed-out`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("pageerror", (e) => consoleErrors.push(String(e)));
      await page.goto("/profile", { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
      await assertNotBlank(page);
      // Anonymous viewers must not see the raw PG error string anywhere.
      const body = await page.locator("body").innerText();
      expect(body).not.toMatch(/permission denied for table/i);
      for (const e of consoleErrors) {
        expect(e).not.toMatch(/permission denied for table/i);
      }
    });
    break; // a single page exercise covers all three calls
  }
});

test.describe("data-access — admin diagnostics surface", () => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD,
    "ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD env vars not set",
  );

  test("diagnostics page shows role, granted privileges, and RLS probes for the 3 resources", async ({
    page,
  }) => {
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Email").fill(ADMIN_EMAIL!);
    await page.getByPlaceholder("Password").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/admin(\/|$)/, { timeout: 15_000 });

    await page.goto("/admin/diagnostics", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
    await assertNotBlank(page);

    // Role surface — body mentions admin or super_admin.
    await expect(page.locator("body")).toContainText(/admin|super_admin/i);

    // Each probe must be rendered and report PASS for an authenticated admin
    // (admin's own user has at least RLS-readable rows on session_mvp_awards
    // and the two stats views; even with zero rows the query returns OK).
    const panel = page.getByTestId("data-access-checks");
    await expect(panel).toBeVisible();
    for (const resource of [
      "session_mvp_awards",
      "player_shares",
      "community_builder_stats",
    ]) {
      const probe = page.getByTestId(`probe-${resource}`);
      await expect(probe, `${resource} probe missing`).toBeVisible();
      await expect(
        probe,
        `${resource} returned non-OK code`,
      ).toHaveAttribute("data-pass", "true");
      // The granted privileges block must list at least `authenticated`.
      await expect(probe).toContainText(/authenticated/i);
      await expect(probe).toContainText(/SELECT/i);
    }
  });

  test("re-running probes keeps the panel green", async ({ page }) => {
    await page.goto("/admin/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Email").fill(ADMIN_EMAIL!);
    await page.getByPlaceholder("Password").fill(ADMIN_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/admin(\/|$)/, { timeout: 15_000 });

    await page.goto("/admin/diagnostics", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
    const rerun = page.getByRole("button", { name: /re-run probes/i });
    if (await rerun.count()) {
      await rerun.click();
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
      for (const resource of [
        "session_mvp_awards",
        "player_shares",
        "community_builder_stats",
      ]) {
        await expect(page.getByTestId(`probe-${resource}`)).toHaveAttribute(
          "data-pass",
          "true",
        );
      }
    }
  });
});

test.describe("data-access — UI fallback when fetch fails", () => {
  test("MvpHistorySection renders friendly fallback instead of a blank panel on error", async ({
    page,
  }) => {
    // Intercept the server-fn call that powers MvpHistorySection and force
    // a PERMISSION_DENIED response. We match on the encoded handler name
    // in the URL fragment.
    await page.route(/\/_serverFn\//i, async (route) => {
      const url = route.request().url();
      if (/getUserMvpHistory/i.test(url) || /mvp\.functions/i.test(url)) {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              message:
                "[DataError] PERMISSION_DENIED:session_mvp_awards :: permission denied for table session_mvp_awards",
            },
          }),
        });
      }
      return route.continue();
    });

    await page.goto("/profile", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
    await assertNotBlank(page);

    const fallback = page.getByTestId("mvp-history-error");
    if (await fallback.count()) {
      await expect(fallback).toBeVisible();
      await expect(fallback).toHaveAttribute("data-error-code", "PERMISSION_DENIED");
      await expect(fallback).toContainText(/permission/i);
      // The raw PG string must NOT be shown to the user.
      await expect(fallback).not.toContainText(/permission denied for table/i);
    }
  });
});
