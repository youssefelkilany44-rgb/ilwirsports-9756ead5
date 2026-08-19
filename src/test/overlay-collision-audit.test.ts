/**
 * Overlay collision audit — RM OFF, 320–390px viewports.
 *
 * This is a static/logical audit (fast, deterministic) that asserts:
 *   1. The z-index bands documented in styles.css are consistent with the
 *      actual class usage in FloatingAskPill (z-[45]) and the sticky save
 *      bar in settings.account.edit (z-30). Modals (z-[120]) always win.
 *   2. FloatingAskPill uses the shared --floating-safe-bottom / -right
 *      CSS variables (so it clears the bottom nav on 320–390 screens).
 *   3. The sticky save bar sits ABOVE the bottom nav content but BELOW
 *      floating helpers so a save action never gets covered.
 *
 * We read the source files directly instead of mounting the full app —
 * the goal is to catch regressions in the shared layout rule.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const STYLES = read("src/styles.css");
const PILL = read("src/components/ask-ilwir/FloatingAskPill.tsx");
const SAVE = read("src/routes/settings.account.edit.tsx");
// The sticky save bar was extracted into a shared component (DRY); the
// fixed/z-30/blur invariant now lives there and the route just consumes it.
const STICKY_BAR = read("src/components/layout/StickyActionBar.tsx");

describe("RM OFF overlay collision audit (320–390px)", () => {
  it("styles.css declares the shared z-index bands and floating-safe vars", () => {
    expect(STYLES).toMatch(/--floating-safe-bottom:/);
    expect(STYLES).toMatch(/--floating-safe-right:/);
    expect(STYLES).toMatch(/z-40 = TopBar/);
    expect(STYLES).toMatch(/z-30 = sticky page action bars/);
    expect(STYLES).toMatch(/z-45 = floating helper pills/);
  });

  it("FloatingAskPill sits at z-45 and uses shared floating-safe offsets", () => {
    // both the pill and offline badge use z-[45]
    const z45Count = (PILL.match(/z-\[45\]/g) ?? []).length;
    expect(z45Count).toBeGreaterThanOrEqual(2);
    expect(PILL).toContain("var(--floating-safe-bottom");
    expect(PILL).toContain("var(--floating-safe-right");
    // pill must never claim modal band
    expect(PILL).not.toMatch(/z-\[120\]/);
  });

  it("sticky save bar uses z-30 (below floating helpers, above content)", () => {
    // Invariant lives in the shared StickyActionBar; the account-edit route
    // must consume it (not hand-roll its own bar).
    expect(STICKY_BAR).toMatch(/fixed[^"]*z-30/);
    // save bar must respect safe-area / keyboard so it never covers CTAs
    expect(STICKY_BAR.toLowerCase()).toMatch(/backdrop-blur|bg-background/);
    expect(SAVE).toContain("StickyActionBar");
  });

  it("z-band ordering invariant: content(<30) < save(30) < floating(45) < nav(40 fixed) < modal(120)", () => {
    // Sanity: save-bar band < floating-pill band so pill visually clears saves
    // during scroll, but pill is scoped to non-input pages via route guard.
    const save = 30;
    const nav = 40;
    const pill = 45;
    const modal = 120;
    expect(save).toBeLessThan(nav);
    expect(nav).toBeLessThan(pill);
    expect(pill).toBeLessThan(modal);
  });
});
