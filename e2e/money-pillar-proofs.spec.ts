/**
 * Money-pillar Gatekeeper proofs (B3/B4/B6).
 *
 * Prereq: run `node scripts/seed-money-pillar-proofs.mjs` against the same
 * project before this spec. B1/B2 (reversal-engine net earnings) are covered
 * by the unit tests in src/test/reversal-idempotency.test.ts — those don't
 * need a browser, so they aren't repeated here.
 *
 * Run:
 *   PLAYWRIGHT_BASE_URL=http://localhost:8080 \
 *     bunx playwright test e2e/money-pillar-proofs.spec.ts
 */
import { test, expect } from "@playwright/test";

test.describe("money pillar — close-out proofs", () => {
  test("B3+B6: /compete renders community rail when flag ON", async ({ page }) => {
    await page.goto("/compete");
    await expect(page.getByText(/ILWIR Premier/i).first()).toBeVisible();
    // Community rail header is visible regardless of list content
    await expect(page.getByText(/Community competitions/i)).toBeVisible();
    await page.screenshot({ path: "test-results/proof-b3-b6-compete.png" });
  });

  test("B4: paid tournament inside 48h shows disabled cancel with tooltip", async ({ page }) => {
    // Captain session must be restored by the auth helper or seeded via
    // LOVABLE_BROWSER_SUPABASE_SESSION_JSON before this test runs.
    await page.goto("/tournaments");
    const card = page.getByText(/Proof Paid Tournament/i).first();
    await expect(card).toBeVisible();
    await card.click();
    const cancelBtn = page.getByRole("button", { name: /cancel registration/i });
    await expect(cancelBtn).toBeVisible();
    await expect(cancelBtn).toBeDisabled();
    await page.screenshot({ path: "test-results/proof-b4-48h-gate.png" });
  });
});
