import { test, expect, Page } from "@playwright/test";

/**
 * Regression: a user at level 6 or higher must never show a *lower* level
 * after a hard refresh or after navigating between the three surfaces that
 * read xp_events (profile, rewards, athlete-stats).
 *
 * Requires a seeded account with >= L6 XP. Skips if env not configured so
 * CI doesn't fail silently — see docs/e2e-required-secrets.md.
 */

const EMAIL = process.env.LEVEL6_E2E_EMAIL;
const PASSWORD = process.env.LEVEL6_E2E_PASSWORD;
const MIN_LEVEL = 6;

test.describe("Level persistence (L6+ user)", () => {
  test.skip(
    !EMAIL || !PASSWORD,
    "LEVEL6_E2E_EMAIL / LEVEL6_E2E_PASSWORD not set — see docs/e2e-required-secrets.md",
  );

  async function login(page: Page) {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(EMAIL!);
    await page.getByLabel(/password/i).fill(PASSWORD!);
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 15_000 });
  }

  async function readLevel(page: Page): Promise<number> {
    // Match "Level 7", "Lvl 7", "L7" — the level chip on every surface.
    const txt = await page.locator("body").innerText();
    const m =
      txt.match(/\bLevel\s+(\d{1,2})\b/i) ??
      txt.match(/\bLvl\.?\s*(\d{1,2})\b/i) ??
      txt.match(/\bL(\d{2})\b/);
    if (!m) throw new Error("No level chip found on page");
    return parseInt(m[1], 10);
  }

  test("level never drops below baseline across refreshes & navigation", async ({ page }) => {
    await login(page);

    // Baseline from profile.
    await page.goto("/profile");
    await page.waitForLoadState("networkidle");
    const baseline = await readLevel(page);
    expect(baseline, "seeded account should be L6+").toBeGreaterThanOrEqual(MIN_LEVEL);

    // Hard refresh on profile.
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(await readLevel(page), "level dropped after profile refresh").toBeGreaterThanOrEqual(
      baseline,
    );

    // Athlete stats surface.
    await page.goto("/athlete-stats");
    await page.waitForLoadState("networkidle");
    expect(
      await readLevel(page),
      "athlete-stats shows lower level than profile",
    ).toBeGreaterThanOrEqual(baseline);

    // Hard refresh on athlete-stats.
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(
      await readLevel(page),
      "level dropped after athlete-stats refresh",
    ).toBeGreaterThanOrEqual(baseline);

    // Rewards page.
    await page.goto("/rewards");
    await page.waitForLoadState("networkidle");
    expect(await readLevel(page), "rewards shows lower level than profile").toBeGreaterThanOrEqual(
      baseline,
    );

    // Hard refresh on rewards.
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(await readLevel(page), "level dropped after rewards refresh").toBeGreaterThanOrEqual(
      baseline,
    );

    // Round-trip: athlete-stats → profile → athlete-stats.
    await page.goto("/profile");
    await page.waitForLoadState("networkidle");
    expect(await readLevel(page), "level dropped on return to profile").toBeGreaterThanOrEqual(
      baseline,
    );

    await page.goto("/athlete-stats");
    await page.waitForLoadState("networkidle");
    expect(
      await readLevel(page),
      "level dropped on return to athlete-stats",
    ).toBeGreaterThanOrEqual(baseline);
  });
});
