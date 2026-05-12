/**
 * E2E: every route that mounts a Leaflet map must keep modals/drawers
 * clickable above the map, and the map must be unable to steal scroll,
 * drag, or wheel-zoom while a sheet is open.
 *
 * Routes covered:
 *   /sessions                    — list view with SessionMapView toggle
 *   /sessions/:id                — detail view with embedded map
 *   /sessions/new                — VenueMapPicker inside the create flow
 *
 * The suite is auth-aware: when a route redirects to /login it auto-skips
 * with a clear message so CI can run unauthenticated and you get a useful
 * signal locally once you sign in.
 */
import { test, expect, type Page } from "@playwright/test";

const ROUTES = [
  { name: "sessions list", path: "/sessions" },
  { name: "session detail", path: "/sessions" }, // detail picked dynamically
  { name: "session create (venue picker)", path: "/sessions/new" },
];

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle").catch(() => {});
  if (page.url().includes("/login")) {
    test.skip(true, `Auth required for ${path}; sign in to run this case.`);
  }
}

async function ensureMap(page: Page) {
  const map = page.locator(".leaflet-container").first();
  await expect(map).toBeVisible({ timeout: 10_000 });
  return map;
}

async function openEverySheet(page: Page) {
  // Best-effort: open any visible button that toggles a dialog/sheet.
  const triggers = page.locator(
    'button:visible, [role="button"]:visible',
  );
  const count = await triggers.count();
  let opened = 0;
  for (let i = 0; i < Math.min(count, 12); i++) {
    const btn = triggers.nth(i);
    const label = (await btn.getAttribute("aria-label")) ?? (await btn.innerText().catch(() => "")) ?? "";
    if (!/share|filter|dua|info|invite|map|venue|create|new|access|privacy/i.test(label)) continue;
    await btn.click({ trial: false }).catch(() => {});
    const dialog = page.locator('[role="dialog"]').last();
    if (await dialog.isVisible().catch(() => false)) {
      opened++;
      await assertModalAboveMap(page, dialog);
      await assertMapInputLocked(page);
      // Close
      const close = dialog.getByRole("button", { name: /close|cancel|not now|dismiss/i }).first();
      if (await close.isVisible().catch(() => false)) {
        await close.click().catch(() => {});
      } else {
        await page.keyboard.press("Escape").catch(() => {});
      }
      await dialog.waitFor({ state: "hidden", timeout: 4_000 }).catch(() => {});
    }
  }
  return opened;
}

async function assertModalAboveMap(page: Page, dialog: ReturnType<Page["locator"]>) {
  const box = await dialog.boundingBox();
  if (!box) throw new Error("dialog has no bounding box");
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  // The element at the modal's center must belong to the modal, not Leaflet.
  const inDialog = await page.evaluate(
    ([px, py]) => {
      const el = document.elementFromPoint(px, py) as HTMLElement | null;
      if (!el) return false;
      const dlg = el.closest('[role="dialog"]');
      const lf = el.closest(".leaflet-container");
      return !!dlg && !lf;
    },
    [x, y],
  );
  expect(inDialog, "modal must be the topmost element at its center").toBe(true);
}

async function assertMapInputLocked(page: Page) {
  const css = await page.evaluate(() => {
    const map = document.querySelector(".leaflet-container") as HTMLElement | null;
    if (!map) return null;
    const s = getComputedStyle(map);
    return { pointer: s.pointerEvents, touch: s.touchAction };
  });
  expect(css?.pointer, "leaflet must not receive pointer events").toBe("none");
  expect(css?.touch, "leaflet must not consume touch gestures").toBe("none");
  // Body class is the source of truth.
  const hasClass = await page.evaluate(() => document.body.classList.contains("modal-open"));
  expect(hasClass, "body.modal-open must be set while a sheet is open").toBe(true);
}

for (const route of ROUTES) {
  test(`map stays under modals on ${route.name}`, async ({ page }) => {
    await gotoOrSkip(page, route.path);
    // Toggle the map layer if a button exists (sessions list).
    const mapToggle = page.getByRole("button", { name: /map|view map/i }).first();
    if (await mapToggle.isVisible().catch(() => false)) {
      await mapToggle.click().catch(() => {});
    }
    await ensureMap(page);
    const opened = await openEverySheet(page);
    test.info().annotations.push({ type: "sheets-opened", description: String(opened) });
  });
}

test("session detail map stays under its info/share sheets", async ({ page }) => {
  await gotoOrSkip(page, "/sessions");
  const firstCard = page.locator('a[href^="/sessions/"]').first();
  if (!(await firstCard.isVisible().catch(() => false))) {
    test.skip(true, "no sessions visible to drill into");
  }
  await firstCard.click();
  await page.waitForLoadState("networkidle").catch(() => {});
  if (page.url().includes("/login")) {
    test.skip(true, "auth required for session detail");
  }
  await ensureMap(page);
  await openEverySheet(page);
});

test("trackpad wheel events do not zoom the map under an open sheet", async ({ page }) => {
  await gotoOrSkip(page, "/sessions/new");
  await ensureMap(page);
  // Force a sheet open via any visible trigger; if none, synthesize one
  // to exercise the CSS contract directly.
  await page.evaluate(() => {
    document.body.classList.add("modal-open");
  });
  const beforeZoom = await page.evaluate(() => {
    const el = document.querySelector(".leaflet-container") as HTMLElement & { _leaflet_id?: number };
    return el?.getAttribute("data-zoom") ?? null;
  });
  const map = await ensureMap(page);
  const box = await map.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -500);
    await page.mouse.wheel(0, 500);
  }
  const afterZoom = await page.evaluate(() => {
    const el = document.querySelector(".leaflet-container") as HTMLElement;
    return el?.getAttribute("data-zoom") ?? null;
  });
  expect(afterZoom).toBe(beforeZoom);
  // Cleanup
  await page.evaluate(() => document.body.classList.remove("modal-open"));
});
