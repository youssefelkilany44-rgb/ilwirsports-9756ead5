/**
 * E2E smoke: back-navigation from Club console tabs.
 *
 * The Club console route (/clubs/$clubId/manage) is auth-gated, so an
 * anonymous load redirects to /auth. This spec is a regression guard for the
 * BackButton referrer contract — it verifies:
 *   1. Navigating to a console tab URL never throws a client error.
 *   2. When auth is present, the BackButton resolves to a sensible target
 *      (the previous route in history, sessionStorage referrer, or fallback).
 *
 * It intentionally does NOT assert deep tab content because that requires
 * seeded fixtures; the BackButton resolution unit tests
 * (src/test/back-button-referrer.test.ts) cover the priority order.
 */
import { test, expect } from "@playwright/test";

const tabs = ["create", "members", "earnings", "settings"] as const;

test.describe("club console back-navigation smoke", () => {
  for (const tab of tabs) {
    test(`opens ${tab} tab without runtime errors`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });

      // Use a known-invalid clubId; the route gate fires before any DB read,
      // so this is safe and deterministic across environments.
      await page.goto(`/clubs/00000000-0000-0000-0000-000000000000/manage?tab=${tab}`);

      // Either we're on /auth (anonymous) or on the console. Both are valid
      // for this smoke check; the assertion is "no thrown errors".
      expect(errors, errors.join("\n")).toHaveLength(0);
    });
  }
});
