/**
 * E2E CI smoke: sign-in → invite → onboarding identity sprint.
 *
 * Verifies the complete authenticated journey ILWIR depends on:
 *   1. Public auth surfaces (/login, invalid invite) render without a
 *      logged-out flash or blank screen.
 *   2. Signed-in user reaches /onboarding (or /, if already onboarded)
 *      with no redirect loop.
 *   3. `useUserId()` (React hook) and `getClientUserId()` (plain helper)
 *      resolve the SAME identity once auth boot is ready. Any drift means
 *      one source raced the other and protected UI will eventually 401.
 *   4. Invalid invite tokens land on a clear error, not a dead end.
 *
 * Auth scenarios require env vars; without them they're skipped (the
 * unauthenticated guards still run so regressions stay covered).
 *   E2E_USER_EMAIL
 *   E2E_USER_PASSWORD
 *   E2E_INVITE_TOKEN      (optional — exercises the valid-invite path)
 */
import { test, expect, type Page } from "@playwright/test";

const USER_EMAIL = process.env.E2E_USER_EMAIL;
const USER_PASSWORD = process.env.E2E_USER_PASSWORD;
const VALID_INVITE = process.env.E2E_INVITE_TOKEN;
const INVALID_INVITE = "ci-smoke-not-a-real-token-0000";

type Identity = {
  hookUserId: string | null | undefined;
  clientUserId: string | null;
  authReady: boolean;
  updatedAt: number;
};

async function readIdentity(page: Page): Promise<Identity | null> {
  return page.evaluate(() => (window as any).__ilwirAuthIdentity ?? null);
}

async function waitForAuthReady(page: Page, timeout = 10_000): Promise<Identity> {
  const start = Date.now();
  let last: Identity | null = null;
  while (Date.now() - start < timeout) {
    last = await readIdentity(page);
    if (last?.authReady) return last;
    await page.waitForTimeout(150);
  }
  throw new Error(`authBoot never became ready (last=${JSON.stringify(last)})`);
}

async function assertNotBlank(page: Page) {
  const text = (await page.locator("body").innerText()).trim();
  expect(text.length, "page rendered blank").toBeGreaterThan(20);
  await expect(page.locator("vite-error-overlay")).toHaveCount(0);
}

async function withE2eFlag(page: Page, path: string) {
  const sep = path.includes("?") ? "&" : "?";
  await page.goto(`${path}${sep}e2e=identity`, { waitUntil: "domcontentloaded" });
}

async function signIn(page: Page) {
  await withE2eFlag(page, "/login");
  await page.getByPlaceholder(/email/i).first().fill(USER_EMAIL!);
  await page.getByPlaceholder(/password/i).first().fill(USER_PASSWORD!);
  await page.getByRole("button", { name: /sign in|log in/i }).first().click();
  // Land anywhere off /login (could be /onboarding, /, or a deferred deep link).
  await page.waitForURL((u) => !new URL(u).pathname.startsWith("/login"), {
    timeout: 15_000,
  });
}

test.describe("identity smoke — public surfaces (always run)", () => {
  test("/login renders without flash or blank screen", async ({ page }) => {
    await withE2eFlag(page, "/login");
    await assertNotBlank(page);
    // Even signed-out, the bridge must publish authReady=true and null ids.
    const id = await waitForAuthReady(page);
    expect(id.hookUserId ?? null, "hook id should be null when signed out").toBeNull();
    expect(id.clientUserId, "client id should be null when signed out").toBeNull();
  });

  test("invalid invite token surfaces a clear error, no dead end", async ({ page }) => {
    await withE2eFlag(page, `/admin/invite/${INVALID_INVITE}`);
    await assertNotBlank(page);
    // Unauthenticated visitor: the page MUST route them to sign in, not crash.
    // Once authBoot resolves, status flips from "checking" to "need-auth".
    await expect(
      page.getByRole("link", { name: /sign in to accept/i }),
    ).toBeVisible({ timeout: 10_000 });
    // Confirm we're still on the invite URL (no redirect loop swallowed it).
    expect(new URL(page.url()).pathname).toBe(`/admin/invite/${INVALID_INVITE}`);
  });
});

test.describe("identity smoke — authenticated journey", () => {
  test.skip(
    !USER_EMAIL || !USER_PASSWORD,
    "E2E_USER_EMAIL / E2E_USER_PASSWORD env vars not set",
  );

  test("sign in → useUserId and getClientUserId resolve the SAME id", async ({ page }) => {
    await signIn(page);
    await assertNotBlank(page);
    const id = await waitForAuthReady(page);
    expect(id.authReady, "authBoot ready after sign-in").toBe(true);
    expect(id.hookUserId, "hook id present after sign-in").toBeTruthy();
    expect(id.clientUserId, "client id present after sign-in").toBeTruthy();
    expect(
      id.hookUserId,
      `identity mismatch: hook=${id.hookUserId} client=${id.clientUserId}`,
    ).toBe(id.clientUserId);
  });

  test("post sign-in landing is a real page, not /login (no redirect loop)", async ({
    page,
  }) => {
    await signIn(page);
    const path = new URL(page.url()).pathname;
    expect(path).not.toMatch(/^\/login/);
    expect(path).not.toMatch(/^\/auth/);
    await assertNotBlank(page);
  });

  test("invalid invite while signed in surfaces a categorized error code", async ({
    page,
  }) => {
    await signIn(page);
    await withE2eFlag(page, `/admin/invite/${INVALID_INVITE}`);
    await assertNotBlank(page);
    const accept = page.getByRole("button", { name: /accept invite/i });
    await accept.waitFor({ timeout: 10_000 });
    await accept.click();
    // Server fn should reject. Success copy must NOT appear.
    await expect(page.getByText(/admin access granted/i)).toHaveCount(0);
    // Typed error code surfaces in the data-testid block (categorized UI).
    const codeEl = page.getByTestId("invite-error-code");
    await expect(codeEl).toBeVisible({ timeout: 10_000 });
    const code = (await codeEl.innerText()).trim().toUpperCase();
    expect(
      ["INVITE NOT FOUND", "INVITE EXPIRED", "INVITE USED", "INVITE EMAIL MISMATCH"],
      `unexpected invite error code: ${code}`,
    ).toContain(code);
    await expect(page.getByTestId("invite-error-message")).toBeVisible();
    // Identity must remain consistent through the failed attempt.
    const id = await readIdentity(page);
    expect(id?.hookUserId).toBe(id?.clientUserId);
  });

  test("navigating to /onboarding keeps identity consistent across tabs", async ({
    page,
  }) => {
    await signIn(page);
    const before = await waitForAuthReady(page);
    await withE2eFlag(page, "/onboarding");
    await assertNotBlank(page);
    // /onboarding either renders the wizard OR redirects to / if complete.
    const path = new URL(page.url()).pathname;
    expect(["/onboarding", "/"], `unexpected post-onboarding path: ${path}`).toContain(path);
    const after = await waitForAuthReady(page);
    expect(after.hookUserId).toBe(before.hookUserId);
    expect(after.clientUserId).toBe(before.clientUserId);
    expect(after.hookUserId).toBe(after.clientUserId);
  });
});

test.describe("identity smoke — valid invite (opt-in)", () => {
  test.skip(
    !USER_EMAIL || !USER_PASSWORD || !VALID_INVITE,
    "E2E_INVITE_TOKEN not set",
  );

  test("valid invite accepts and lands inside /admin", async ({ page }) => {
    await signIn(page);
    await withE2eFlag(page, `/admin/invite/${VALID_INVITE}`);
    const accept = page.getByRole("button", { name: /accept invite/i });
    await accept.waitFor({ timeout: 10_000 });
    await accept.click();
    await page.waitForURL(/\/admin(\/|$)/, { timeout: 15_000 });
    expect(new URL(page.url()).pathname).not.toMatch(/\/admin\/(login|invite)/);
    const id = await readIdentity(page);
    expect(id?.hookUserId).toBe(id?.clientUserId);
  });
});
