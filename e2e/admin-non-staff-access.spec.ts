/**
 * E2E: non-staff authenticated users — every /admin route must redirect
 * to /admin/login (or render a denied state), and ZERO hops in the
 * navigation chain may touch the user-facing /login.
 *
 * Skipped when NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD aren't set.
 */
import { test, expect, type Page } from "@playwright/test";
import { attachRedirectLogOnFailure } from "./_helpers/auth-redirect-log";

const NON_STAFF_EMAIL = process.env.NON_STAFF_E2E_EMAIL;
const NON_STAFF_PASSWORD = process.env.NON_STAFF_E2E_PASSWORD;

// Default sweep — overrideable via env without editing this spec:
//   ADMIN_NONSTAFF_ALLOWLIST="/admin,/admin/support,/admin/qr"
//     If set, ONLY these paths are tested (overrides the default list).
//   ADMIN_NONSTAFF_DENYLIST="/admin/orders,/admin/sponsors"
//     If set, these paths are removed from the sweep (applied after
//     allowlist resolution).
// Both vars accept a comma- or newline-separated list. Leading/trailing
// whitespace is trimmed and empty entries are dropped.
const DEFAULT_NESTED_ADMIN = [
  "/admin",
  "/admin/support",
  "/admin/diagnostics",
  "/admin/payments",
  "/admin/payments-health",
  "/admin/qr",
  "/admin/notifications",
  "/admin/notifications/campaigns",
  "/admin/notifications/monitoring",
  "/admin/store",
  "/admin/orders",
  "/admin/sponsors",
];

function parseList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const ALLOWLIST = parseList(process.env.ADMIN_NONSTAFF_ALLOWLIST);
const DENYLIST = new Set(parseList(process.env.ADMIN_NONSTAFF_DENYLIST));
const NESTED_ADMIN = (ALLOWLIST.length > 0 ? ALLOWLIST : DEFAULT_NESTED_ADMIN).filter(
  (p) => !DENYLIST.has(p),
);

// eslint-disable-next-line no-console
console.log(
  `[admin-non-staff] sweeping ${NESTED_ADMIN.length} routes` +
    (ALLOWLIST.length ? " (allowlist applied)" : "") +
    (DENYLIST.size ? ` (denylist removed ${DENYLIST.size})` : ""),
);

test.skip(
  !NON_STAFF_EMAIL || !NON_STAFF_PASSWORD,
  "NON_STAFF_E2E_EMAIL / NON_STAFF_E2E_PASSWORD env vars not set",
);

test.describe("non-staff authenticated — must never reach /login", () => {
  test.afterEach(attachRedirectLogOnFailure);

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      try {
        window.localStorage.setItem("debugAuthRedirects", "1");
        (window as any).__DEBUG_AUTH_REDIRECTS__ = true;
      } catch {
        /* noop */
      }
    });
    // Sign in as non-staff via /login.
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder(/email/i).fill(NON_STAFF_EMAIL!);
    await page.getByPlaceholder(/password/i).fill(NON_STAFF_PASSWORD!);
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    // Pathname equality — `/admin/login` must NOT count as `/login`.
    await page.waitForURL((u) => u.pathname !== "/login", {
      timeout: 20_000,
    });
  });

  for (const path of NESTED_ADMIN) {
    test(`non-staff ${path} -> /admin/login, never /login`, async ({ page }) => {
      const chain: string[] = [];
      page.on("framenavigated", (f) => {
        if (f === page.mainFrame()) chain.push(new URL(f.url()).pathname);
      });

      await page.goto(path, { waitUntil: "domcontentloaded" });
      await page
        .waitForLoadState("networkidle", { timeout: 5_000 })
        .catch(() => {});

      const final = new URL(page.url()).pathname;

      // Zero hops on user-facing /login.
      const userLoginHops = chain.filter(
        (p) => p === "/login" || p.startsWith("/login/"),
      );
      expect(
        userLoginHops,
        `chain bounced through /login: ${chain.join(" → ")}`,
      ).toEqual([]);

      // Acceptable end states: redirected to /admin/login (most routes)
      // or stayed on the path showing a "not authorized" view.
      const allowed =
        final === "/admin/login" || final === path;
      expect(
        allowed,
        `non-staff at ${path} ended at ${final} (chain: ${chain.join(" → ")})`,
      ).toBe(true);
    });
  }
});
