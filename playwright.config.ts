import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright config for map ↔ modal stacking E2E.
 *
 * Run locally:
 *   bunx playwright install chromium
 *   PLAYWRIGHT_BASE_URL=http://localhost:8080 bunx playwright test
 *
 * Or against the preview URL:
 *   PLAYWRIGHT_BASE_URL=https://id-preview--<id>.lovable.app bunx playwright test
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:8080",
    // Always retain trace, screenshot, and video on failure so RLS,
    // onboarding-redirect, and admin-analytics regressions are diagnosable
    // straight from the uploaded Playwright report.
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    extraHTTPHeaders: process.env.DEBUG_AUTH_REDIRECTS
      ? { "x-debug-auth-redirects": "1" }
      : undefined,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "mobile-safari", use: { ...devices["iPhone 13"] } },
  ],
});
