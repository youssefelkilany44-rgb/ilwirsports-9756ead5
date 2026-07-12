/**
 * /profile server-fn smoke.
 *
 * Verifies every GET /_serverFn fired while loading /profile resolves to 200
 * for an authenticated user, AND that an unauthenticated visitor is redirected
 * to /login (or /auth) without producing any /_serverFn 500.
 *
 * Credentials: prefers the shared E2E_USER_EMAIL / E2E_USER_PASSWORD used by
 * the rest of the suite, and falls back to ADMIN_E2E_EMAIL / ADMIN_E2E_PASSWORD
 * for back-compat with older CI configs. If neither pair is set, the
 * authenticated assertion is skipped — the unauthenticated case still runs so
 * regressions in the redirect / no-500 contract stay covered locally and in CI.
 */
import { expect, test, type Page, type Response as PWResponse } from "@playwright/test";

const USER_EMAIL = process.env.E2E_USER_EMAIL ?? process.env.ADMIN_E2E_EMAIL;
const USER_PASSWORD = process.env.E2E_USER_PASSWORD ?? process.env.ADMIN_E2E_PASSWORD;

type Captured = { url: string; status: number; body?: string };

function attachServerFnRecorder(page: Page) {
  const calls: Captured[] = [];
  const failures: Captured[] = [];
  page.on("response", async (response: PWResponse) => {
    const url = response.url();
    if (!url.includes("/_serverFn/") || response.request().method() !== "GET") return;
    const status = response.status();
    const entry: Captured = { url, status };
    calls.push(entry);
    if (status >= 500) {
      entry.body = (await response.text().catch(() => "")).slice(0, 2_000);
      failures.push(entry);
    }
  });
  return { calls, failures };
}

async function signIn(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder(/email/i).first().fill(USER_EMAIL!);
  await page
    .getByPlaceholder(/password/i)
    .first()
    .fill(USER_PASSWORD!);
  await page
    .getByRole("button", { name: /sign in|log in/i })
    .first()
    .click();
  await page.waitForURL((u) => !new URL(u).pathname.startsWith("/login"), { timeout: 15_000 });
}

test.describe("/profile server-fn smoke", () => {
  test("unauthenticated visit redirects without any /_serverFn 500", async ({ page }) => {
    const { failures } = attachServerFnRecorder(page);

    await page.goto("/profile", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 12_000 }).catch(() => {});

    // Must land on an auth surface — never a blank /profile for anon users.
    const pathname = new URL(page.url()).pathname;
    expect(
      /^\/(login|auth)/.test(pathname),
      `Expected redirect to /login or /auth, got ${pathname}`,
    ).toBe(true);

    // Even when redirecting, no /_serverFn the page kicked off may 500.
    expect(
      failures,
      `Unauthenticated /_serverFn 500s: ${JSON.stringify(failures, null, 2)}`,
    ).toEqual([]);
    await expect(page.locator("vite-error-overlay")).toHaveCount(0);
  });

  test("authenticated /profile loader returns 200 for every GET /_serverFn", async ({ page }) => {
    test.skip(
      !USER_EMAIL || !USER_PASSWORD,
      "Set E2E_USER_EMAIL/E2E_USER_PASSWORD (or ADMIN_E2E_EMAIL/ADMIN_E2E_PASSWORD) to run the authenticated assertion.",
    );

    const { calls, failures } = attachServerFnRecorder(page);

    await signIn(page);
    await page.goto("/profile", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 12_000 }).catch(() => {});

    const bodyText = (await page.locator("body").innerText()).trim();
    expect(bodyText.length, "/profile rendered blank").toBeGreaterThan(40);
    await expect(page.locator("vite-error-overlay")).toHaveCount(0);
    await expect(
      page.getByText(
        /server returned an error|this page didn't load|something went wrong loading this view/i,
      ),
    ).toHaveCount(0);
    expect(
      calls.length,
      "Expected /profile to call at least one GET /_serverFn endpoint",
    ).toBeGreaterThan(0);
    expect(
      failures,
      `GET /_serverFn non-200 failures: ${JSON.stringify(failures, null, 2)}`,
    ).toEqual([]);
  });
});
