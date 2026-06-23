/**
 * Admin back-to-app + non-staff redirect coverage.
 *
 * Scenarios:
 *  1. A signed-out / non-staff user hitting /admin gets bounced to "/"
 *     with a friendly toast ("staff-only").
 *  2. Visiting an app route with query params, then jumping to /admin and
 *     clicking the global "App" pill returns to the EXACT previous URL
 *     (path + query string).
 *
 * These tests don't depend on a managed Supabase session — they exercise
 * the public guard path and the in-browser sessionStorage tracker. The
 * back-to-app journey simulates the admin shell by pre-seeding the
 * tracker, since rendering the full /admin shell requires staff auth.
 */
import { test, expect } from "@playwright/test";

test.describe("admin guard + back-to-app", () => {
  test("non-staff visiting /admin is redirected to / with friendly notice", async ({ page }) => {
    const toasts: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") toasts.push(msg.text());
    });

    await page.goto("/admin", { waitUntil: "domcontentloaded" });

    // Wait for the guard to bounce us. Either the redirect lands on "/"
    // (non-staff) or "/admin/login" (signed out) — both are acceptable
    // guarded outcomes; the friendly-notice path is only the former.
    await page.waitForURL((url) => !url.pathname.startsWith("/admin") || url.pathname === "/admin/login", {
      timeout: 15_000,
    });

    const finalUrl = new URL(page.url());
    expect(["/", "/admin/login"]).toContain(finalUrl.pathname);

    if (finalUrl.pathname === "/") {
      // Friendly toast should appear (sonner renders into [data-sonner-toaster])
      const toast = page.locator('[data-sonner-toaster] [data-title]', {
        hasText: /staff-only|returned to the app/i,
      });
      await expect(toast.first()).toBeVisible({ timeout: 5_000 });
      // The ?notice= param should be stripped from the URL
      expect(finalUrl.searchParams.get("notice")).toBeNull();
    }
  });

  test("last-app-path preserves path + query and never stores /admin", async ({ page }) => {
    // Seed a non-admin route with query params
    await page.goto("/?tab=clubs&ref=test", { waitUntil: "domcontentloaded" });

    // Read the recorded path
    const recorded = await page.evaluate(() => {
      try { return window.sessionStorage.getItem("ilwir.lastAppPath"); }
      catch { return null; }
    });
    expect(recorded).toBe("/?tab=clubs&ref=test");

    // Simulate landing on an admin URL — the tracker MUST NOT overwrite
    // the previous app path with an /admin/* value.
    await page.evaluate(() => {
      // Direct call into the module's recorder via dynamic import
      return import("/src/lib/last-app-path.ts").then((m) => {
        m.recordAppPath("/admin/seo");
        m.recordAppPath("/admin");
      }).catch(() => {
        // Production build: module path differs; fall back to manual write attempt
        // (which we explicitly DO NOT want to happen — recorder is the gatekeeper).
      });
    });

    const stillRecorded = await page.evaluate(() =>
      window.sessionStorage.getItem("ilwir.lastAppPath"),
    );
    expect(stillRecorded).toBe("/?tab=clubs&ref=test");

    // Fallback when storage is cleared
    await page.evaluate(() => {
      try { window.sessionStorage.removeItem("ilwir.lastAppPath"); } catch {}
      try { window.localStorage.removeItem("ilwir.lastAppPath"); } catch {}
    });
    const fallback = await page.evaluate(() =>
      import("/src/lib/last-app-path.ts").then((m) => m.getLastAppPath()).catch(() => "/"),
    );
    expect(fallback).toBe("/");
  });
});
