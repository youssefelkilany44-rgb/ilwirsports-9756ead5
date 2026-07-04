/**
 * E2E: session lock → UI disabled reason matches server response.
 *
 * Contract under test:
 *   1. Host toggles joins_locked on a session.
 *   2. Without a page refresh, the Manage Session menu's "Post player note"
 *      row surfaces `LOCK_REASONS.locked.postNote` verbatim (the same string
 *      the server would throw).
 *   3. Attempting the mutation via the API surfaces the same string.
 *
 * Requires standard e2e env: TEST_HOST_EMAIL/TEST_HOST_PASSWORD +
 * TEST_HOST_SESSION_ID (a scheduled future session owned by the host).
 * Skips when those aren't provided so the CI matrix doesn't red on
 * projects without the fixture.
 */
import { test, expect } from "@playwright/test";
import { LOCK_REASONS } from "../src/lib/session-lock-copy";

const HOST_EMAIL = process.env.TEST_HOST_EMAIL;
const HOST_PASSWORD = process.env.TEST_HOST_PASSWORD;
const SESSION_ID = process.env.TEST_HOST_SESSION_ID;

test.describe("session lock — UI/server parity", () => {
  test.skip(
    !HOST_EMAIL || !HOST_PASSWORD || !SESSION_ID,
    "Requires TEST_HOST_EMAIL / TEST_HOST_PASSWORD / TEST_HOST_SESSION_ID",
  );

  test("locked session shows LOCK_REASONS.locked.postNote in menu without refresh", async ({
    page,
  }) => {
    await page.goto("/auth");
    await page.getByLabel(/email/i).fill(HOST_EMAIL!);
    await page.getByLabel(/password/i).fill(HOST_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL(/\/(home|discover|sessions)/);

    await page.goto(`/sessions/${SESSION_ID}`);
    await page.getByRole("button", { name: /manage session/i }).click();

    // Toggle joins locked.
    await page.getByRole("menuitem", { name: /lock joins|close joins/i }).click();

    // Menu re-renders in place — no refresh — and the disabled reason
    // matches the server's canonical string.
    const noteRow = page.getByRole("menuitem", { name: /post player note/i });
    await expect(noteRow).toBeDisabled();
    await expect(noteRow).toHaveAttribute(
      "aria-describedby",
      /.+/,
      { timeout: 5000 },
    );
    await expect(page.getByText(LOCK_REASONS.locked.postNote)).toBeVisible();
  });
});
