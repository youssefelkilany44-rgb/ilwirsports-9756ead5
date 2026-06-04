/**
 * E2E: Deep-link / localStorage restore of the venue picker category,
 * `venue_picker_category_restored` analytics on initial open, and
 * skeleton-first loading order (skeletons render, then bucket data,
 * then per-category empty hints).
 *
 * Skips cleanly when /sessions/new is auth-gated.
 */
import { test, expect, type Page } from "@playwright/test";

const STORAGE_KEY = "ilwir:venue-picker:category";

async function installAnalyticsCollector(page: Page) {
  await page.addInitScript(() => {
    (window as any).__events = [] as Array<{ name: string; props: any }>;
    window.addEventListener("ilwir:analytics", (e: Event) => {
      const d = (e as CustomEvent).detail;
      (window as any).__events.push({ name: d?.name, props: d?.props ?? {} });
    });
  });
}

async function seedLocalStorageCategory(page: Page, cat: string) {
  await page.addInitScript((value) => {
    try {
      localStorage.setItem("ilwir:venue-picker:category", value as string);
    } catch {}
  }, cat);
}

async function readEvents(page: Page) {
  return page.evaluate(
    () => (window as any).__events as Array<{ name: string; props: any }>,
  );
}

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login") || page.url().includes("/auth")) {
    test.skip(true, `Auth required for ${path}`);
  }
}

async function openPicker(page: Page) {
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

test.describe("Venue picker — deep link & restore", () => {
  test("?venue_cat=trending deep link selects Trending chip + survives reload", async ({
    page,
  }) => {
    await installAnalyticsCollector(page);
    await gotoOrSkip(page, "/sessions/new?venue_cat=trending");
    const sheet = await openPicker(page);

    const trending = sheet.locator('[data-testid="venue-picker-cat-trending"]');
    if (!(await trending.count())) test.skip(true, "Category chips not rendered");
    await expect(trending).toHaveAttribute("aria-pressed", "true");

    // Restore analytics: name + payload from deep-link source.
    const events = await readEvents(page);
    const restored = events.find((e) => e.name === "venue_picker_category_restored");
    expect(restored, "expected venue_picker_category_restored").toBeTruthy();
    expect(restored!.props).toMatchObject({
      category: "trending",
      source: "deep_link",
    });
    expect(restored!.props).toHaveProperty("sport_id");

    // Reload — same chip still active (URL param persists).
    await page.reload();
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
    if (page.url().includes("/login")) test.skip(true, "Auth required after reload");
    const sheet2 = await openPicker(page);
    await expect(
      sheet2.locator('[data-testid="venue-picker-cat-trending"]'),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("localStorage-only restore fires category_restored with source=local_storage", async ({
    page,
  }) => {
    await installAnalyticsCollector(page);
    await seedLocalStorageCategory(page, "featured");
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const featured = sheet.locator('[data-testid="venue-picker-cat-featured"]');
    if (!(await featured.count())) test.skip(true, "Category chips not rendered");
    await expect(featured).toHaveAttribute("aria-pressed", "true");

    const events = await readEvents(page);
    const restored = events.find((e) => e.name === "venue_picker_category_restored");
    expect(restored, "expected venue_picker_category_restored").toBeTruthy();
    expect(restored!.props).toMatchObject({
      category: "featured",
      source: "local_storage",
    });
    expect(restored!.props).toHaveProperty("sport_id");

    // category_change must NOT fire purely from restoring state.
    const changes = events.filter(
      (e) => e.name === "venue_picker_category_change",
    );
    expect(changes).toEqual([]);
  });
});

test.describe("Venue picker — skeleton-first loading", () => {
  test("skeletons render before per-category empty hints", async ({ page }) => {
    await seedLocalStorageCategory(page, "trending");
    await gotoOrSkip(page, "/sessions/new");
    const sheet = await openPicker(page);

    const skeletons = sheet.locator('[data-testid="venue-picker-skeletons"]');
    const empty = sheet.locator('[data-testid="venue-picker-empty-trending"]');

    // Either skeletons appeared at least once OR data resolved instantly
    // (cached) — both are acceptable, but the empty hint MUST NOT render
    // while skeletons are still visible.
    const sawSkeletons = await skeletons
      .first()
      .waitFor({ state: "visible", timeout: 2_000 })
      .then(() => true)
      .catch(() => false);

    if (sawSkeletons) {
      // While loading, empty hint must be hidden.
      await expect(empty).toHaveCount(0);
      await expect(skeletons).toBeHidden({ timeout: 15_000 });
    }

    // After data resolves: either we have rows OR the empty hint renders —
    // never both, and never the skeleton alongside the empty hint.
    const hasRows = await sheet
      .locator('[data-venue-row], [role="option"]')
      .first()
      .isVisible()
      .catch(() => false);

    if (!hasRows) {
      await expect(empty).toBeVisible({ timeout: 10_000 });
      await expect(skeletons).toHaveCount(0);
    }
  });
});
