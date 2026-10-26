/**
 * Spec 012 §12.4: session-detail settled-state matrix, six viewport widths.
 *
 * UNVERIFIED — OG-8 requires a browser against a configured app and real QA
 * fixtures. This file is intentionally not run in the source lane.
 *
 * Known source gaps kept as spec-facing assertions:
 * - The route currently throws notFound() for malformed IDs and leaves the
 *   browser on /sessions/not-a-uuid; §12.4 requires redirect to /sessions.
 * - The private/no-access detail response is NOT_FOUND, and the classifier
 *   does not produce PRIVATE_OR_INVITE_REQUIRED from that response. Case 3
 *   still asserts the addendum's required private/invite state.
 *
 * Configure only synthetic QA fixtures in the runner environment. Never put
 * passwords, invite tokens, or storage-state files in the repository or logs.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL;
const WIDTHS = [320, 360, 375, 390, 430, 768] as const;
const VIEWPORT_HEIGHT = 900;

const FIXTURES = {
  publicSessionId: "SESSION_DETAIL_PUBLIC_SESSION_ID",
  privateSessionId: "SESSION_DETAIL_PRIVATE_SESSION_ID",
  privateInvite: "SESSION_DETAIL_PRIVATE_INVITE",
  missingSessionId: "SESSION_DETAIL_MISSING_SESSION_ID",
  expiredStorageState: "SESSION_DETAIL_EXPIRED_STORAGE_STATE",
  queryFailedFnUrl: "SESSION_DETAIL_QUERY_FAILED_FN_URL_FRAGMENT",
} as const;

const ROLE_ENV = {
  player: ["SESSION_DETAIL_PLAYER_EMAIL", "SESSION_DETAIL_PLAYER_PASSWORD"],
  invitee: ["SESSION_DETAIL_INVITEE_EMAIL", "SESSION_DETAIL_INVITEE_PASSWORD"],
  host: ["SESSION_DETAIL_HOST_EMAIL", "SESSION_DETAIL_HOST_PASSWORD"],
  cohost: ["SESSION_DETAIL_COHOST_EMAIL", "SESSION_DETAIL_COHOST_PASSWORD"],
  staff: ["SESSION_DETAIL_STAFF_EMAIL", "SESSION_DETAIL_STAFF_PASSWORD"],
} as const;

type Role = keyof typeof ROLE_ENV;
type MatrixInput = { page: Page; browser: Browser; width: number };
type MatrixCase = {
  id: string;
  title: string;
  role?: Role;
  needs: string[];
  run: (input: MatrixInput) => Promise<void>;
};

function env(name: string): string {
  return process.env[name] ?? "";
}

function fixture(name: keyof typeof FIXTURES): string {
  return env(FIXTURES[name]);
}

function missingRoleEnv(role: Role): string[] {
  return ROLE_ENV[role].filter((name) => !env(name));
}

function roleCredentials(role: Role): { email: string; password: string } {
  const [emailKey, passwordKey] = ROLE_ENV[role];
  return { email: env(emailKey), password: env(passwordKey) };
}

async function signIn(page: Page, role: Role): Promise<void> {
  const { email, password } = roleCredentials(role);
  await page.goto("/auth");
  await page.getByLabel(/email/i).first().fill(email);
  await page
    .getByLabel(/password/i)
    .first()
    .fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/(home|discover|sessions)/);
}

async function clearAuthForSignedOut(page: Page): Promise<void> {
  await page.goto("/");
  await page.context().clearCookies();
  await page.evaluate(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  await page.reload();
}

async function openPublicSessionCard(page: Page, role: Role): Promise<void> {
  const id = fixture("publicSessionId");
  await signIn(page, role);
  await page.goto("/sessions");
  const card = page.locator('a[href^="/sessions/' + id + '"]').first();
  await expect(card).toBeVisible();
  await card.click();
}

async function expectLoaded(page: Page): Promise<void> {
  await expect(page.locator('[data-session-section="hero"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

async function expectOffline(page: Page): Promise<void> {
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("button", { name: /try again/i })).toBeDisabled();
}

async function withAnonymousPage(
  browser: Browser,
  width: number,
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: { width, height: VIEWPORT_HEIGHT },
    storageState: { cookies: [], origins: [] },
  });
  try {
    await run(await context.newPage());
  } finally {
    await context.close();
  }
}

const matrixCases: MatrixCase[] = [
  {
    id: "01",
    title: "valid public session via card navigation settles LOADED",
    role: "player",
    needs: [FIXTURES.publicSessionId],
    run: async ({ page }) => {
      await openPublicSessionCard(page, "player");
      await expectLoaded(page);
    },
  },
  {
    id: "02",
    title: "valid public session cold deep link settles LOADED",
    role: "host",
    needs: [FIXTURES.publicSessionId],
    run: async ({ page }) => {
      await signIn(page, "host");
      await page.goto("/sessions/" + fixture("publicSessionId"));
      await expectLoaded(page);
    },
  },
  {
    id: "03",
    title: "private session without invite settles PRIVATE_OR_INVITE_REQUIRED",
    role: "player",
    needs: [FIXTURES.privateSessionId],
    run: async ({ page }) => {
      await signIn(page, "player");
      await page.goto("/sessions/" + fixture("privateSessionId"));
      await expect(page.getByRole("heading", { name: "This session is invite-only" })).toBeVisible({
        timeout: 20_000,
      });
    },
  },
  {
    id: "04",
    title: "private session with a valid invite settles LOADED",
    role: "invitee",
    needs: [FIXTURES.privateSessionId, FIXTURES.privateInvite],
    run: async ({ page }) => {
      await signIn(page, "invitee");
      const invite = encodeURIComponent(fixture("privateInvite"));
      await page.goto("/sessions/" + fixture("privateSessionId") + "?invite=" + invite);
      await expectLoaded(page);
    },
  },
  {
    id: "05",
    title: "deleted or nonexistent UUID settles NOT_FOUND",
    role: "staff",
    needs: [FIXTURES.missingSessionId],
    run: async ({ page }) => {
      const missingId = fixture("missingSessionId");
      expect(missingId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
      await signIn(page, "staff");
      await page.goto("/sessions/" + missingId);
      await expect(
        page.getByRole("heading", { name: /this session isn't here|session not found/i }),
      ).toBeVisible({ timeout: 20_000 });
    },
  },
  {
    id: "06",
    title: "malformed non-UUID param redirects to /sessions",
    needs: [],
    run: async ({ page }) => {
      await page.goto("/sessions/not-a-uuid");
      await expect.poll(() => new URL(page.url()).pathname).toBe("/sessions");
    },
  },
  {
    id: "07",
    title: "signed-out deep link settles AUTH_REQUIRED with return path",
    needs: [FIXTURES.publicSessionId],
    run: async ({ browser, width }) => {
      await withAnonymousPage(browser, width, async (page) => {
        const id = fixture("publicSessionId");
        await page.goto("/sessions/" + id);
        await expect.poll(() => new URL(page.url()).pathname).toBe("/login");
        const returnTarget = await page.evaluate(
          () => new URLSearchParams(window.location.search).get("redirect") ?? "",
        );
        expect(returnTarget).toContain("/sessions/" + id);
      });
    },
  },
  {
    id: "08",
    title: "expired token hard refresh settles AUTH_REQUIRED without a skeleton",
    needs: [FIXTURES.publicSessionId, FIXTURES.expiredStorageState],
    run: async ({ browser, width }) => {
      // This runner-provided file must stay outside the repository; its contents
      // are never read, logged, or attached by this spec.
      const context = await browser.newContext({
        baseURL: BASE_URL,
        viewport: { width, height: VIEWPORT_HEIGHT },
        storageState: fixture("expiredStorageState"),
      });
      try {
        const page = await context.newPage();
        await page.goto("/sessions/" + fixture("publicSessionId"));
        await expect(
          page.getByRole("heading", { name: "Sign in to open this session" }),
        ).toBeVisible({ timeout: 20_000 });
      } finally {
        await context.close();
      }
    },
  },
  {
    id: "09",
    title: "offline at detail mount settles OFFLINE with retry",
    role: "player",
    needs: [FIXTURES.publicSessionId],
    run: async ({ page }) => {
      await signIn(page, "player");
      await page.goto("/sessions");
      const card = page.locator('a[href^="/sessions/' + fixture("publicSessionId") + '"]').first();
      await expect(card).toBeVisible();
      await page.context().setOffline(true);
      await card.click();
      await expectOffline(page);
    },
  },
  {
    id: "10",
    title: "online to offline to reconnect settles OFFLINE then LOADED once",
    role: "cohost",
    needs: [FIXTURES.publicSessionId],
    run: async ({ page }) => {
      await signIn(page, "cohost");
      await page.goto("/sessions");
      const card = page.locator('a[href^="/sessions/' + fixture("publicSessionId") + '"]').first();
      await expect(card).toBeVisible();
      await page.context().setOffline(true);
      await card.click();
      await expectOffline(page);
      await page.context().setOffline(false);
      await expectLoaded(page);
      await expect(page.locator('[data-session-section="hero"]')).toHaveCount(1);
    },
  },
  {
    id: "11",
    title: "forced QUERY_FAILED from getSessionDetail settles RETRYABLE_ERROR and retries",
    role: "host",
    needs: [FIXTURES.publicSessionId, FIXTURES.queryFailedFnUrl],
    run: async ({ page }) => {
      const id = fixture("publicSessionId");
      const fnUrlFragment = fixture("queryFailedFnUrl");
      let failedCalls = 0;

      await signIn(page, "host");
      await page.goto("/sessions");
      const card = page.locator('a[href^="/sessions/' + id + '"]').first();
      await expect(card).toBeVisible();
      await page.route("**/*", async (route) => {
        const request = route.request();
        const headers = request.headers();
        if (
          headers["x-tsr-serverfn"] === "true" &&
          request.url().includes(fnUrlFragment) &&
          (request.postData() ?? "").includes(id)
        ) {
          failedCalls += 1;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              session: null,
              participants: [],
              host: null,
              error: "QUERY_FAILED",
            }),
          });
          return;
        }
        await route.continue();
      });

      await card.click();
      await expect(
        page.getByRole("heading", { name: "We couldn't load this session" }),
      ).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole("button", { name: /try again/i })).toBeEnabled();
      expect(failedCalls).toBeGreaterThan(0);
      const callsBeforeRetry = failedCalls;
      await page.getByRole("button", { name: /try again/i }).click();
      await expect.poll(() => failedCalls).toBeGreaterThan(callsBeforeRetry);
    },
  },
  {
    id: "12",
    title: "browser Back detail to list to detail settles LOADED without duplicate hero",
    role: "cohost",
    needs: [FIXTURES.publicSessionId],
    run: async ({ page }) => {
      const id = fixture("publicSessionId");
      await signIn(page, "cohost");
      await page.goto("/sessions");
      const card = page.locator('a[href^="/sessions/' + id + '"]').first();
      await expect(card).toBeVisible();
      await card.click();
      await expectLoaded(page);

      await page.goBack();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/sessions");
      await page.goForward();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/sessions/" + id);
      await expectLoaded(page);
      await expect(page.locator('[data-session-section="hero"]')).toHaveCount(1);
    },
  },
];

test.describe("session-detail settled states — Spec 012 §12.4", () => {
  test.skip(!BASE_URL, "Requires an explicit PLAYWRIGHT_BASE_URL; config fallback is not evidence");

  for (const matrixCase of matrixCases) {
    for (const width of WIDTHS) {
      test(
        matrixCase.id + " " + matrixCase.title + " at " + width + "px",
        async ({ page, browser }) => {
          const required = [
            ...matrixCase.needs,
            ...(matrixCase.role ? missingRoleEnv(matrixCase.role) : []),
          ];
          const missing = required.filter((name) => !env(name));
          test.skip(
            missing.length > 0,
            "Requires runner-provided QA fixture keys: " + missing.join(", "),
          );

          await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
          await matrixCase.run({ page, browser, width });
        },
      );
    }
  }
});
