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
import {
  assertRetryPayload,
  assertRetrySequence,
  AUTH_BOOT_RETRY_SCHEMA_VERSION,
} from "../src/lib/auth-boot-telemetry";

const BASE = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080";

/**
 * Per-engine visual tolerance — set in playwright.config.ts via
 * `metadata.visualTolerance`. Falls back to a single global env
 * (E2E_VISUAL_TOLERANCE) and finally to 0.02 (2% pixels).
 */
function visualTolerance(): number {
  const fromProject = (test.info().project.metadata as { visualTolerance?: number } | undefined)
    ?.visualTolerance;
  if (typeof fromProject === "number" && Number.isFinite(fromProject)) return fromProject;
  return Number(process.env.E2E_VISUAL_TOLERANCE ?? 0.02);
}

// `assertRetryPayload` and `assertRetrySequence` are imported from the
// shared contract module so app code and E2E never drift.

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
      (window as any).__retryEvents = [] as Array<Record<string, unknown>>;
      window.addEventListener("ilwir:auth-boot-retry", (e: Event) => {
        (window as any).__retryEvents.push({ ...(e as CustomEvent).detail });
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

    // Install sentinels and snapshot navigation timing — a full reload
    // would wipe all of them AND bump performance.getEntriesByType.length.
    const navBefore = await page.evaluate(() => {
      (window as unknown as { __noReloadSentinel?: boolean }).__noReloadSentinel = true;
      const input = document.createElement("input");
      input.id = "__state_persist_probe";
      input.value = "persisted";
      document.body.appendChild(input);
      return performance.getEntriesByType("navigation").length;
    });

    // Click retry — the seam is cleared, gate re-runs authBoot.ready()
    // in-place (no navigation, no reload).
    await retry.click();

    // Sentinel + DOM probe still present → no full reload happened.
    const persisted = await page.evaluate(() => ({
      sentinel: (window as any).__noReloadSentinel === true,
      probe:
        (document.getElementById("__state_persist_probe") as HTMLInputElement | null)?.value ??
        null,
      retries: ((window as any).__retryEvents ?? []) as Array<Record<string, unknown>>,
      retryCount: (window as any).__ilwirAuthBootRetries ?? 0,
      navEntries: performance.getEntriesByType("navigation").length,
    }));
    expect(
      persisted.sentinel,
      "retry triggered a full page reload — expected in-place re-run",
    ).toBe(true);
    expect(persisted.probe, "DOM state was wiped — retry should not reload").toBe("persisted");
    // Navigation timing entry count must be unchanged — a reload or hard
    // navigation would append a new PerformanceNavigationTiming entry.
    expect(
      persisted.navEntries,
      "navigation entry count changed — retry should not trigger a full navigation",
    ).toBe(navBefore);

    // URL should be identical apart from the seam param being stripped.
    const urlAfter = page.url();
    expect(urlAfter.replace(/[?&]e2e_auth_boot=fail/, ""), "navigation occurred on retry").toBe(
      urlBefore.replace(/[?&]e2e_auth_boot=fail/, ""),
    );

    // Telemetry: exactly one event fired, payload strictly typed.
    expect(persisted.retries, "retry telemetry event was not emitted").toHaveLength(1);
    assertRetryPayload(persisted.retries[0], 1);
    expect(persisted.retryCount).toBe(1);

    // Duplicate-guard: wait a beat and re-read to confirm no extra
    // events are emitted during the retry transition.
    await page.waitForTimeout(500);
    const settled = await page.evaluate(
      () => ((window as any).__retryEvents ?? []) as Array<Record<string, unknown>>,
    );
    expect(
      settled,
      "duplicate ilwir:auth-boot-retry events emitted during transition",
    ).toHaveLength(1);
    assertRetryPayload(settled[0], 1);

    // Visual regression with engine-tuned tolerance.
    await expect(page).toHaveScreenshot("auth-boot-retry-mid-recovery.png", {
      fullPage: true,
      maxDiffPixelRatio: visualTolerance(),
      animations: "disabled",
      caret: "hide",
    });
    expect(
      await page.locator("[data-protected-shell]").count(),
      "protected shell visible during retry recovery — visual regression",
    ).toBe(0);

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
  // auth-boot-loading is on screen. We capture a screenshot during the
  // loading window for visual confirmation.
  for (const route of ["/admin", "/onboarding"] as const) {
    test(`no protected chrome under slow network: ${route}`, async ({ page }) => {
      await page.route(/supabase\.co\/auth\//, async (route) => {
        await new Promise((r) => setTimeout(r, 1500));
        await route.continue();
      });
      await page.goto(`${BASE}${route}`, { waitUntil: "commit" });
      await expect(page.getByTestId("auth-boot-loading")).toBeVisible({ timeout: 3_000 });

      // Engine-named visual regression captured EXACTLY during the
      // slow-network resolution window. The filename embeds the project
      // (chromium / firefox / webkit / mobile-safari) so each engine
      // keeps an independent baseline and tolerance.
      const engine = test.info().project.name;
      await expect(page).toHaveScreenshot(
        `auth-boot-slow-network-${route.replace(/\//g, "_")}-${engine}.png`,
        {
          fullPage: true,
          maxDiffPixelRatio: visualTolerance(),
          animations: "disabled",
          caret: "hide",
        },
      );
      const flashed = await page.locator("[data-protected-shell]").count();
      expect(flashed, "protected shell painted before authBoot resolved under slow network").toBe(
        0,
      );

      await assertNoProtectedFlash(page);
    });
  }
});

test.describe("AuthBootGate telemetry sequencing", () => {
  test("multi-retry sequence has no gaps or duplicates", async ({ page }) => {
    // Capture every dispatched payload so we can validate the entire
    // sequence with assertRetrySequence() — fails the test if attempts
    // arrive out-of-order, duplicated, or with version drift.
    await page.addInitScript(() => {
      (window as any).__retryEvents = [];
      window.addEventListener("ilwir:auth-boot-retry", (e: Event) => {
        (window as any).__retryEvents.push((e as CustomEvent).detail);
      });
    });

    await page.goto(`${BASE}/admin?e2e_auth_boot=fail`);
    const retry = page.getByTestId("auth-boot-retry");

    // Re-arm the failure seam before each click so the gate goes back
    // into its error state and surfaces the retry button again.
    for (let i = 0; i < 3; i++) {
      await expect(retry).toBeVisible();
      await page.evaluate(() => {
        (window as any).__ilwirAuthBootFail = true;
      });
      await retry.click();
    }

    const captured = await page.evaluate(() => ((window as any).__retryEvents ?? []) as unknown[]);
    expect(captured, "expected exactly 3 retry events").toHaveLength(3);
    // Shared contract helper — throws on gaps, duplicates, version drift.
    expect(() => assertRetrySequence(captured)).not.toThrow();
  });

  test("schema version mismatch fails loudly with clear message", async ({ page }) => {
    await page.goto(`${BASE}/admin?e2e_auth_boot=fail`);

    // Forge a payload stamped with a wrong schema version and feed it
    // through the shared consumer helper exactly the way the gate would.
    const forgedVersion = AUTH_BOOT_RETRY_SCHEMA_VERSION + 99;
    const forged = { v: forgedVersion, attempt: 1 };

    let caught: Error | null = null;
    try {
      assertRetryPayload(forged, 1);
    } catch (e) {
      caught = e as Error;
    }
    expect(caught, "version-mismatch payload was accepted").not.toBeNull();
    expect(caught!.message).toMatch(/schema version mismatch/i);
    expect(caught!.message).toContain(`v${AUTH_BOOT_RETRY_SCHEMA_VERSION}`);
    expect(caught!.message).toContain(`v${forgedVersion}`);
  });
});
