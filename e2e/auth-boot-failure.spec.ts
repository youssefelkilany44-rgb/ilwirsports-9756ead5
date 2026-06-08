/**
 * authBoot failure & retry — E2E smoke.
 *
 * Two concerns owned here, kept in one spec so CI exit-code reflects
 * "the protected shells handle boot failure correctly":
 *
 *   1. Failure injection — `?e2e_auth_boot=fail` flips <AuthBootGate />
 *      into its error state immediately. We assert the error UI is
 *      visible, the retry button works, and protected admin/onboarding
 *      chrome never appears before `auth-boot-loading` / `auth-boot-error`
 *      resolves to children.
 *
 *   2. Flash guard — at every transition we assert that if the gate's
 *      loading sentinel is on the page, NO element marked
 *      `data-protected-shell` is also rendered. This is the structural
 *      regression check for the historical "admin chrome flashes
 *      before redirect" bug.
 *
 * Spec contract: docs/redirect-allowlist.md
 */
import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080";

/**
 * Assert the page never shows protected chrome while AuthBootGate is
 * still in its loading or error state. Polls a handful of times to
 * cover the redirect/transition window.
 */
async function assertNoProtectedFlash(page: Page) {
  for (let i = 0; i < 5; i++) {
    const gateBusy = await page
      .locator('[data-testid="auth-boot-loading"], [data-testid="auth-boot-error"]')
      .count();
    if (gateBusy === 0) return;
    const protectedChrome = await page.locator("[data-protected-shell]").count();
    expect(
      protectedChrome,
      "protected shell rendered while AuthBootGate was still busy — redirect-loop / flash regression",
    ).toBe(0);
    await page.waitForTimeout(120);
  }
}

test.describe("AuthBootGate failure injection", () => {
  test("admin shell shows error UI when boot fails, retry recovers", async ({ page }) => {
    // Capture telemetry emissions from the gate's retry hook.
    await page.addInitScript(() => {
      (window as any).__retryEvents = [] as number[];
      window.addEventListener("ilwir:auth-boot-retry", (e: Event) => {
        (window as any).__retryEvents.push((e as CustomEvent).detail.attempt);
      });
    });

    await page.goto(`${BASE}/admin?e2e_auth_boot=fail`);
    await assertNoProtectedFlash(page);

    // Error UI is on screen with retry affordance.
    const errorEl = page.getByTestId("auth-boot-error");
    await expect(errorEl).toBeVisible();
    await expect(page.getByTestId("auth-boot-error-message")).toContainText(/e2e|session/i);
    const retry = page.getByTestId("auth-boot-retry");
    await expect(retry).toBeVisible();

    // Initial attempt counter + URL snapshot for the no-reload check.
    const attemptBefore = Number(await errorEl.getAttribute("data-auth-boot-attempt"));
    expect(attemptBefore).toBe(0);
    const urlBefore = page.url();

    // Install sentinels; a full page reload would wipe both.
    await page.evaluate(() => {
      (window as unknown as { __noReloadSentinel?: boolean }).__noReloadSentinel = true;
      const input = document.createElement("input");
      input.id = "__state_persist_probe";
      input.value = "persisted";
      document.body.appendChild(input);
    });

    // Click retry — the seam is cleared, gate re-runs authBoot.ready()
    // in-place (no navigation, no reload).
    await retry.click();

    // Sentinel + DOM probe still present → no full reload happened.
    const persisted = await page.evaluate(() => ({
      sentinel: (window as any).__noReloadSentinel === true,
      probe:
        (document.getElementById("__state_persist_probe") as HTMLInputElement | null)?.value ?? null,
      retries: ((window as any).__retryEvents ?? []) as number[],
      retryCount: (window as any).__ilwirAuthBootRetries ?? 0,
    }));
    expect(persisted.sentinel, "retry triggered a full page reload — expected in-place re-run").toBe(true);
    expect(persisted.probe, "DOM state was wiped — retry should not reload").toBe("persisted");
    // URL should be identical (seam is stripped by replaceState, query param was the seam itself —
    // so the URL changes only by removal of `?e2e_auth_boot=fail`, not via navigation).
    const urlAfter = page.url();
    expect(urlAfter.replace(/[?&]e2e_auth_boot=fail/, ""), "navigation occurred on retry").toBe(
      urlBefore.replace(/[?&]e2e_auth_boot=fail/, ""),
    );

    // Telemetry hook fired with the incremented attempt counter.
    expect(persisted.retries, "retry telemetry event was not emitted").toEqual([1]);
    expect(persisted.retryCount).toBe(1);

    // Error UI clears once authBoot resolves, proving retry re-ran the gate.
    await expect(errorEl).toBeHidden({ timeout: 5_000 });
    await assertNoProtectedFlash(page);
  });

  test("onboarding shell shows error UI when boot fails", async ({ page }) => {
    await page.goto(`${BASE}/onboarding?e2e_auth_boot=fail`);
    await assertNoProtectedFlash(page);
    await expect(page.getByTestId("auth-boot-error")).toBeVisible();
    await expect(page.getByTestId("auth-boot-retry")).toBeVisible();
  });
});

test.describe("protected-UI flash guard", () => {
  for (const route of ["/admin", "/onboarding"] as const) {
    test(`no protected chrome before AuthBootGate resolves: ${route}`, async ({ page }) => {
      await page.goto(`${BASE}${route}`, { waitUntil: "commit" });
      await assertNoProtectedFlash(page);
    });
  }

  // Slow-network variant: artificially delay every Supabase auth round-trip
  // so authBoot.ready() resolves visibly later than first paint. The flash
  // guard must still hold — no [data-protected-shell] may appear while
  // auth-boot-loading is on screen.
  for (const route of ["/admin", "/onboarding"] as const) {
    test(`no protected chrome under slow network: ${route}`, async ({ page }) => {
      await page.route(/supabase\.co\/auth\//, async (route) => {
        await new Promise((r) => setTimeout(r, 1500));
        await route.continue();
      });
      await page.goto(`${BASE}${route}`, { waitUntil: "commit" });
      // Loading sentinel should be visible thanks to the injected latency.
      await expect(page.getByTestId("auth-boot-loading")).toBeVisible({ timeout: 3_000 });
      // And during that window, no protected shell may render.
      const flashed = await page.locator("[data-protected-shell]").count();
      expect(flashed, "protected shell painted before authBoot resolved under slow network").toBe(0);
      await assertNoProtectedFlash(page);
    });
  }
});
