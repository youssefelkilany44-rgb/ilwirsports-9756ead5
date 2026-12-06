import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

/**
 * Visits every sidebar route in src/routes/admin.tsx NAV_SECTIONS and fails on:
 *  - an error boundary (route fallback, "Admin unavailable", root view error),
 *  - a page that is still showing a loading state after the wait,
 *  - an uncaught page error.
 *
 * Admin pages can take 10-30s on a cold first visit, so the wait is long and
 * polled; a short wait would report slow pages as broken.
 * Requires ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD. Read-only: it only navigates.
 */
const ADMIN = { email: process.env.ADMIN_E2E_EMAIL, password: process.env.ADMIN_E2E_PASSWORD };
const SETTLE_MS = Number(process.env.ADMIN_SWEEP_SETTLE_MS ?? 45_000);

function sidebarRoutes(): string[] {
  const src = readFileSync("src/routes/admin.tsx", "utf8");
  const start = src.indexOf("const NAV_SECTIONS");
  const end = src.indexOf("const ADMIN_NAV_HIDDEN");
  return [...src.slice(start, end).matchAll(/\{ to: "([^"]+)"/g)].map((m) => m[1]);
}

test.describe("admin sidebar sweep", () => {
  test.skip(!ADMIN.email || !ADMIN.password, "ADMIN_E2E creds not set");
  test.setTimeout(30 * 60_000);

  test("every sidebar route renders without error or permanent loading", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel(/email/i).first().fill(ADMIN.email!);
    await page.getByLabel(/password/i).first().fill(ADMIN.password!);
    await page.getByRole("button", { name: /sign in|log in/i }).first().click();
    await page.waitForURL(/\/admin(\/|$)/, { timeout: 30_000 });

    const routes = sidebarRoutes();
    expect(routes.length).toBeGreaterThan(50);

    let pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    const failures: string[] = [];
    for (const route of routes) {
      pageErrors = [];
      await page.goto(route, { waitUntil: "domcontentloaded" });
      const deadline = Date.now() + SETTLE_MS;
      let verdict = "loading";
      while (Date.now() < deadline) {
        const state = await page.evaluate(() => {
          const t = document.body?.innerText ?? "";
          if (document.querySelector("#route-error-title") || /Admin unavailable|Something went wrong loading this view/i.test(t)) return "error";
          const busy = document.querySelector('[aria-busy="true"], [role="progressbar"], .animate-pulse');
          return busy || t.trim().length < 200 ? "loading" : "ready";
        });
        if (state !== "loading") { verdict = state; break; }
        await page.waitForTimeout(1500);
      }
      if (verdict !== "ready") failures.push(`${route}: ${verdict === "error" ? "error boundary" : "still loading after " + SETTLE_MS + "ms"}`);
      if (pageErrors.length) failures.push(`${route}: page error: ${pageErrors[0].slice(0, 160)}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });
});
