/**
 * E2E: Venue picker error/retry state, open-close persistence of the
 * selected category chip, and a soft time-budget check that skeletons
 * resolve before per-category empty hints render.
 *
 * Network failure is simulated with page.context().setOffline(true), which
 * forces the TanStack serverFn POST to fail without needing to match a
 * specific endpoint path. Skips cleanly when /sessions/new is auth-gated.
 */
import { test, expect, type Page, type Locator } from "@playwright/test";

async function installAnalyticsCollector(page: Page) {
  await page.addInitScript(() => {
    (window as any).__events = [] as Array<{ name: string; props: any; ts: number }>;
    window.addEventListener("ilwir:analytics", (e: Event) => {
      const d = (e as CustomEvent).detail;
      (window as any).__events.push({
        name: d?.name,
        props: d?.props ?? {},
        ts: Date.now(),
      });
    });
  });
}

async function readEvents(page: Page) {
  return page.evaluate(
    () =>
      (window as any).__events as Array<{ name: string; props: any; ts: number }>,
  );
}

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}`);
  }
}

async function openPicker(page: Page): Promise<Locator> {
  const sportChip = page
    .getByRole("button", {
      name: /football|badminton|basketball|tennis|futsal|cricket|pickleball/i,
    })
    .first();
  if (await sportChip.count()) await sportChip.click().catch(() => {});
  const trigger = page
    .getByRole("button", { name: /pick a .* venue|pick a venue|selected venue/i })
    .first();
  await expect(trigger).toBeVisible({ timeout: 10_000 });
  await trigger.click();
  const sheet = page.locator('[role="dialog"]').last();
  await expect(sheet).toBeVisible({ timeout: 5_000 });
  return sheet;
}

async function closePicker(page: Page, sheet: Locator) {
  // ESC reliably closes Radix dialogs without depending on close-button labels.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden({ timeout: 5_000 });
}

test.describe("Venue picker — error state + retry", () => {
  test("offline failure shows error UI, Retry fires analytics + recovers", async ({
    page,
    context,
  }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new");

    // Cut the network before opening so the venues serverFn fails immediately.
    await context.setOffline(true);

    const sheet = await openPicker(page);

    const errorBox = sheet.locator('[data-testid="venue-picker-error"]');
    await expect(errorBox).toBeVisible({ timeout: 15_000 });
    await expect(errorBox).toHaveAttribute("role", "alert");

    // Bucket-error analytics fires with the right shape.
    const errEvents = await readEvents(page);
    const bucketError = errEvents.find(
      (e) => e.name === "venue_picker_bucket_error",
    );
    expect(bucketError, "expected venue_picker_bucket_error").toBeTruthy();
    expect(bucketError!.props).toHaveProperty("category");
    expect(bucketError!.props).toHaveProperty("sport_id");
    expect(bucketError!.props).toHaveProperty("message");

    // Restore the network, tap Retry, verify analytics + recovery.
    await context.setOffline(false);
    const retry = sheet.locator('[data-testid="venue-picker-retry"]');
    await expect(retry).toBeVisible();
    await retry.click();

    const afterRetry = await readEvents(page);
    const retryEvt = afterRetry.find((e) => e.name === "venue_picker_retry");
    expect(retryEvt, "expected venue_picker_retry").toBeTruthy();
    expect(retryEvt!.props).toMatchObject({ source: "error_state" });
    expect(retryEvt!.props).toHaveProperty("category");
    expect(retryEvt!.props).toHaveProperty("sport_id");

    // Error should clear once the refetch resolves.
    await expect(errorBox).toBeHidden({ timeout: 15_000 });
  });
});

test.describe("Venue picker — category persistence across open/close", () => {
  test("selected Trending chip remains active after closing & reopening", async ({
    page,
  }) => {
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);
    const trending = sheet.locator('[data-testid="venue-picker-cat-trending"]');
    if (!(await trending.count())) test.skip(true, "Category chips not rendered");
    await trending.click();
    await expect(trending).toHaveAttribute("aria-pressed", "true");

    await closePicker(page, sheet);

    const sheet2 = await openPicker(page);
    await expect(
      sheet2.locator('[data-testid="venue-picker-cat-trending"]'),
    ).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("Venue picker — skeleton time budget", () => {
  // Skeletons should resolve into either data or an empty hint within this
  // window. Generous to avoid flake on cold CI, but still catches regressions
  // where loading hangs and the empty hint flashes after multiple seconds.
  const SKELETON_BUDGET_MS = 15_000;

  test("skeletons clear and content/empty resolves within budget", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      try {
        localStorage.setItem("ilwir:venue-picker:category", "trending");
      } catch {}
    });
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);
    const skeletons = sheet.locator('[data-testid="venue-picker-skeletons"]');
    const empty = sheet.locator('[data-testid="venue-picker-empty-trending"]');
    const anyRow = sheet.locator('[data-venue-row], [role="option"]').first();

    const start = Date.now();
    await expect
      .poll(
        async () => {
          const sk = await skeletons.count();
          const em = await empty.isVisible().catch(() => false);
          const row = await anyRow.isVisible().catch(() => false);
          return sk === 0 && (em || row);
        },
        { timeout: SKELETON_BUDGET_MS, message: "skeletons did not resolve in time" },
      )
      .toBe(true);
    const elapsed = Date.now() - start;
    expect(elapsed, `skeleton→content took ${elapsed}ms`).toBeLessThan(
      SKELETON_BUDGET_MS,
    );
  });
});
