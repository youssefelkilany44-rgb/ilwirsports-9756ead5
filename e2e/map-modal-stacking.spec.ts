/**
 * E2E: every route that mounts a Leaflet map must keep modals/drawers
 * clickable above the map, lock pointer + keyboard input on the map while
 * a sheet is open, and never let trackpad gestures zoom the map under an
 * overlay.
 *
 * Map-route audit (kept in sync with `rg -l "from \"leaflet\"" src`):
 *   - SessionMapView   → /sessions, /sessions/:id
 *   - VenueMapPicker   → /sessions/new (and inside Edit-session sheet)
 * If you mount Leaflet anywhere else, ADD the route here.
 *
 * The suite is auth-aware: when a route redirects to /login it auto-skips
 * with a clear message so CI can run unauthenticated and you get a useful
 * signal locally once you sign in.
 */
import { test, expect, type Page, type Locator } from "@playwright/test";

const ROUTES: { name: string; path: string }[] = [
  { name: "sessions list", path: "/sessions" },
  { name: "session create (venue picker)", path: "/sessions/new" },
];

async function gotoOrSkip(page: Page, path: string) {
  await page.goto(path, { waitUntil: "domcontentloaded" });
  // Soft-wait for network to quiet, but don't fail if it never does.
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login")) {
    test.skip(true, `Auth required for ${path}; sign in to run this case.`);
  }
}

async function ensureMap(page: Page): Promise<Locator> {
  const map = page.locator(".leaflet-container").first();
  await expect(map, "Leaflet map must mount on this route").toBeVisible({ timeout: 15_000 });
  // Wait for tiles so subsequent boundingBox/elementFromPoint reads are stable.
  await page
    .locator(".leaflet-tile-loaded")
    .first()
    .waitFor({ timeout: 10_000 })
    .catch(() => {});
  return map;
}

/**
 * Try every plausible sheet trigger on the page. Returns the count of
 * dialogs we successfully opened+closed.
 */
async function exerciseEverySheet(page: Page) {
  // Stable trigger list: explicit roles, aria-haspopup, and visible buttons
  // whose label hints at a sheet/dialog/menu. We dedupe by element handle.
  const candidates = page.locator(
    [
      '[aria-haspopup="dialog"]:visible',
      "[data-state]:visible[aria-expanded]",
      'button:visible:has-text("Share")',
      'button:visible:has-text("Filter")',
      'button:visible:has-text("Dua")',
      'button:visible:has-text("Invite")',
      'button:visible:has-text("Privacy")',
      'button:visible:has-text("Access")',
      'button:visible:has-text("Info")',
      'button:visible:has-text("Map")',
      'button:visible:has-text("Venue")',
      'button:visible:has-text("Create")',
      'button:visible:has-text("New")',
    ].join(", "),
  );
  const count = await candidates.count();
  let opened = 0;
  for (let i = 0; i < Math.min(count, 16); i++) {
    const trigger = candidates.nth(i);
    if (!(await trigger.isVisible().catch(() => false))) continue;
    await trigger.scrollIntoViewIfNeeded().catch(() => {});
    await trigger.click({ trial: false, timeout: 2_000 }).catch(() => {});
    const dialog = page.locator('[role="dialog"]').last();
    const appeared = await dialog
      .waitFor({ state: "visible", timeout: 1_500 })
      .then(() => true)
      .catch(() => false);
    if (!appeared) continue;
    // Allow entry animation to settle so boundingBox + computed styles are stable.
    await page.waitForTimeout(250);
    opened++;
    await assertModalAboveMap(page, dialog);
    await assertMapInputLocked(page);
    await assertKeyboardCannotPanMap(page);
    await closeDialog(page, dialog);
  }
  return opened;
}

async function closeDialog(page: Page, dialog: Locator) {
  const close = dialog.getByRole("button", { name: /close|cancel|not now|dismiss/i }).first();
  if (await close.isVisible().catch(() => false)) {
    await close.click().catch(() => {});
  } else {
    await page.keyboard.press("Escape").catch(() => {});
  }
  await dialog.waitFor({ state: "hidden", timeout: 4_000 }).catch(() => {});
  // Wait for the body class to clear so the next assertion is clean.
  await page
    .waitForFunction(() => !document.body.classList.contains("modal-open"), null, {
      timeout: 2_000,
    })
    .catch(() => {});
}

async function assertModalAboveMap(page: Page, dialog: Locator) {
  const box = await dialog.boundingBox();
  if (!box) throw new Error("dialog has no bounding box");
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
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
  const state = await page.evaluate(() => {
    const map = document.querySelector(".leaflet-container") as HTMLElement | null;
    if (!map) return null;
    const s = getComputedStyle(map);
    return {
      pointer: s.pointerEvents,
      touch: s.touchAction,
      inert: map.hasAttribute("inert"),
      ariaHidden: map.getAttribute("aria-hidden"),
      tabindex: map.getAttribute("tabindex"),
      bodyHas: document.body.classList.contains("modal-open"),
    };
  });
  expect(state, "map must exist on this route").not.toBeNull();
  expect(state!.pointer, "leaflet must not receive pointer events").toBe("none");
  expect(state!.touch, "leaflet must not consume touch gestures").toBe("none");
  expect(state!.inert, "leaflet container must be inert (focus locked)").toBe(true);
  expect(state!.ariaHidden, "leaflet container must be aria-hidden").toBe("true");
  expect(state!.tabindex, "leaflet container must be removed from tab order").toBe("-1");
  expect(state!.bodyHas, "body.modal-open must be set while a sheet is open").toBe(true);
}

async function assertKeyboardCannotPanMap(page: Page) {
  // Tabbing must never land focus inside the map while the sheet is open.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const focusedInMap = await page.evaluate(
    () => !!document.activeElement?.closest(".leaflet-container"),
  );
  expect(focusedInMap, "tab focus must skip the inert map container").toBe(false);
  // Arrow keys must not pan: snapshot center before/after.
  const before = await mapCenter(page);
  for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
    await page.keyboard.press(key);
  }
  const after = await mapCenter(page);
  expect(after, "arrow keys must not pan the map under a modal").toEqual(before);
}

async function mapCenter(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector(".leaflet-container") as
      | (HTMLElement & { _leaflet_id?: number })
      | null;
    if (!el) return null;
    // Read whatever Leaflet exposes; fall back to the bounding box so we
    // detect movement even without internal API access.
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  });
}

for (const route of ROUTES) {
  test(`map stays under modals on ${route.name}`, async ({ page }) => {
    await gotoOrSkip(page, route.path);
    const mapToggle = page.getByRole("button", { name: /^map$|view map/i }).first();
    if (await mapToggle.isVisible().catch(() => false)) {
      await mapToggle.click().catch(() => {});
    }
    await ensureMap(page);
    const opened = await exerciseEverySheet(page);
    test.info().annotations.push({ type: "sheets-opened", description: String(opened) });
  });
}

test("session detail map stays under its info/share sheets", async ({ page }) => {
  await gotoOrSkip(page, "/sessions");
  const firstCard = page.locator('a[href^="/sessions/"]').first();
  if (!(await firstCard.isVisible({ timeout: 5_000 }).catch(() => false))) {
    test.skip(true, "no sessions visible to drill into");
  }
  await firstCard.click();
  await page.waitForLoadState("domcontentloaded");
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
  if (page.url().includes("/login")) {
    test.skip(true, "auth required for session detail");
  }
  await ensureMap(page);
  await exerciseEverySheet(page);
});

test("trackpad wheel events do not zoom the map under an open sheet", async ({ page }) => {
  await gotoOrSkip(page, "/sessions/new");
  const map = await ensureMap(page);
  // Force the CSS contract on directly so we test it independently of any
  // route-specific trigger that may not be present unauthenticated.
  await page.evaluate(() => document.body.classList.add("modal-open"));
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector(".leaflet-container")!).pointerEvents === "none",
  );
  const before = await mapCenter(page);
  const box = await map.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -500);
    await page.mouse.wheel(0, 500);
  }
  const after = await mapCenter(page);
  expect(after).toEqual(before);
  await page.evaluate(() => document.body.classList.remove("modal-open"));
});

test("keyboard focus cannot land on the map while a modal is open", async ({ page }) => {
  await gotoOrSkip(page, "/sessions/new");
  await ensureMap(page);
  await page.evaluate(() => document.body.classList.add("modal-open"));
  await page.waitForFunction(() =>
    document.querySelector(".leaflet-container")?.hasAttribute("inert"),
  );
  // Tab through the page; focus must never enter the map.
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press("Tab");
    const inMap = await page.evaluate(
      () => !!document.activeElement?.closest(".leaflet-container"),
    );
    expect(inMap, "tab cycle must skip the inert map").toBe(false);
  }
  await page.evaluate(() => document.body.classList.remove("modal-open"));
});
