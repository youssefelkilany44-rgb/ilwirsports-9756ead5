/**
 * Hardened flow: leave a session, then verify it disappears from
 * "My Sessions". Waits for the PlaybookPill overlay to be
 * non-interactive (pointer-events: none on the wrapper) before
 * asserting the tab clears.
 */
import { test, expect } from "@playwright/test";

const LEAVEABLE_SESSION_ID =
  process.env.E2E_LEAVEABLE_SESSION_ID ?? "22222222-2222-4222-8222-222222222222";

test("leave session then My Sessions clears", async ({ page }) => {
  await page.goto(`/sessions/${LEAVEABLE_SESSION_ID}`);

  const leaveBtn = page.getByRole("button", { name: /leave (session|waitlist)/i });
  await leaveBtn.waitFor({ state: "visible", timeout: 15_000 });
  await leaveBtn.click();

  // Inline banner must render — no reliance on toast timing.
  await expect(page.getByTestId("left-session-banner")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId("left-session-banner")).toContainText(
    /you left this session/i,
  );

  // Wait for the PlaybookPill wrapper (if present) to be non-interactive so
  // subsequent tab clicks aren't intercepted.
  const pill = page.getByTestId("playbook-pill");
  if (await pill.count()) {
    await expect(pill).toHaveCSS("pointer-events", "none");
  }

  await page.goto("/sessions/mine");
  await page.waitForLoadState("networkidle");

  // Re-check: the leaveable session must NOT appear in My Sessions.
  const card = page.locator(`[data-session-id="${LEAVEABLE_SESSION_ID}"]`);
  await expect(card).toHaveCount(0);
});
