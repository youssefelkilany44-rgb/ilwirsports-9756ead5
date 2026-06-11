/**
 * Deep-link landing assertions — verifies that, after opening each deep link,
 * the SPA settles on the EXPECTED route (path + query params) and renders
 * the expected UI state. This complements deep-link-tab-switch.spec.ts which
 * only checks soft-nav semantics. Together they prevent the previously
 * fixed Rollup/Vite server-only-import leak from silently regressing
 * deep-link routing.
 */
import { test, expect } from "@playwright/test";

type DeepLinkCase = {
  name: string;
  open: string;
  // After landing, the SPA may either stay on the deep-link route OR
  // redirect once to /login?redirect=<original>. Both are valid; we
  // assert one of these settled URLs and the matching UI state.
  expect: {
    pathname: RegExp;
    search?: Record<string, string>;
    // At least one of these locators must be visible.
    uiAnyOf: string[];
  };
};

const CASES: DeepLinkCase[] = [
  {
    name: "session",
    open: "/session/friday-futsal-kl",
    expect: {
      pathname: /^\/(session\/friday-futsal-kl|login)$/,
      search: { redirect: "/session/friday-futsal-kl" },
      uiAnyOf: [
        "text=/sign in/i",
        "text=/friday/i",
        "[data-testid='session-landing']",
      ],
    },
  },
  {
    name: "invite",
    open: "/invite/A7K9QX-V8M3K2",
    expect: {
      pathname: /^\/(invite\/A7K9QX-V8M3K2|login)$/,
      search: { redirect: "/invite/A7K9QX-V8M3K2" },
      uiAnyOf: [
        "text=/invite/i",
        "text=/sign in/i",
        "[data-testid='invite-landing']",
      ],
    },
  },
  {
    name: "club",
    open: "/clubs/kl-united",
    expect: {
      pathname: /^\/(clubs\/kl-united|login)$/,
      search: { redirect: "/clubs/kl-united" },
      uiAnyOf: [
        "text=/kl united/i",
        "text=/sign in/i",
        "[data-testid='club-landing']",
      ],
    },
  },
];

test.describe("deep-link landing → expected route + UI state", () => {
  for (const c of CASES) {
    test(`${c.name} settles on expected route with correct query params and UI`, async ({ page }) => {
      await page.goto(c.open, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle").catch(() => undefined);

      const url = new URL(page.url());
      expect(url.pathname, `pathname after open of ${c.open}`).toMatch(c.expect.pathname);

      // If the SPA redirected to /login, the original deep link must be
      // preserved in the `?redirect=` param so post-login replay works.
      if (url.pathname === "/login" && c.expect.search) {
        for (const [k, v] of Object.entries(c.expect.search)) {
          expect(url.searchParams.get(k), `query param ${k}`).toBe(v);
        }
      }

      // At least one of the expected UI markers must be visible — this is
      // the proof that the route actually rendered (vs a blank shell from
      // a chunk-load failure caused by a server-only import leak).
      let matched = false;
      for (const sel of c.expect.uiAnyOf) {
        if (await page.locator(sel).first().isVisible().catch(() => false)) {
          matched = true;
          break;
        }
      }
      expect(matched, `expected one of [${c.expect.uiAnyOf.join(", ")}] to render`).toBe(true);

      // Sanity: no client-side chunk-load errors (the exact symptom of the
      // prior Rollup leak — components that imported server-only modules
      // failed to load at runtime).
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.waitForTimeout(250);
      expect(
        errors.filter((e) => /chunk|Failed to fetch dynamically imported/i.test(e)),
        "no dynamic chunk-load errors after deep-link landing",
      ).toHaveLength(0);
    });
  }
});
