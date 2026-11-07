import { describe, it, expect } from "vitest";
import { MAIN_NAV_ITEMS, PRIMARY_NAV_ITEMS, MORE_NAV_ITEMS } from "@/lib/main-nav";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * OWNER DECISION 2026-09-04: seven tabs, and Store is one of them.
 *
 * History so nobody reverts this by accident. A measured audit at 375px found the
 * seven-item bar with inter-item gaps of 0, 0, -1, 0, 0, -1 — two pairs overlapping
 * by a pixel and the rest touching. The response was to cut to four primary items
 * plus a More drawer. The owner reversed it: Store is a revenue surface and does not
 * belong behind a drawer, and neither does Deen.
 *
 * The crowding is therefore solved in the ROW, not by removing destinations.
 *
 * THE ASSERTION THAT MATTERS: a gap of exactly zero PASSES a no-horizontal-overflow
 * check and still produces an ambiguous tap. Any gate here asserts GAPS, never
 * overflow. That is why the original crush shipped green.
 */

const NAV = resolve(process.cwd(), "src/components/layout/BottomNav.tsx");

describe("bottom nav: seven primary tabs with scroll-safe touch targets", () => {
  it("exposes all seven destinations as primary", () => {
    expect(PRIMARY_NAV_ITEMS).toHaveLength(7);
    expect(PRIMARY_NAV_ITEMS.map((i) => i.label)).toEqual([
      "Home",
      "Sessions",
      "Chats",
      "Clubs",
      "Deen",
      "Store",
      "Profile",
    ]);
  });

  it("keeps Store in the primary row, because it is the revenue surface", () => {
    expect(PRIMARY_NAV_ITEMS.some((i) => i.to === "/store")).toBe(true);
    expect(MORE_NAV_ITEMS.some((i) => i.to === "/store")).toBe(false);
  });

  it("hides nothing behind More", () => {
    expect(MORE_NAV_ITEMS).toHaveLength(0);
    expect(PRIMARY_NAV_ITEMS).toHaveLength(MAIN_NAV_ITEMS.length);
  });

  it("does not paint a More tab when nothing is behind it", () => {
    const src = readFileSync(NAV, "utf8");
    expect(src).toMatch(/MORE_NAV_ITEMS\.length\s*>\s*0\s*&&/);
  });

  /**
   * MEASURED FLOOR: seven 44px targets + six 3px gaps + 8px row padding = 334px.
   * 320px is therefore IMPOSSIBLE for seven tabs at the iOS minimum touch size, and
   * this gate proved it rather than letting the touch target be quietly shrunk to
   * make a number pass. The layout supports 320px through horizontal scrolling; this row still cannot
   * fit seven 44px targets without scrolling. The honest options are horizontal
   * scrolling or fewer tabs — never a sub-44px target.
   */
  it("seven 44px targets require a scrollable row at 320px", () => {
    const used = PRIMARY_NAV_ITEMS.length * 44 + (PRIMARY_NAV_ITEMS.length - 1) * 3 + 8;
    expect(used).toBeGreaterThan(320);
    const src = readFileSync(NAV, "utf8");
    expect(src).toContain("overflow-x-auto");
    expect(src).toContain("min-w-[44px]");
    expect(src).toContain("snap-start");
  });

  it("NEGATIVE CONTROL: 320px genuinely cannot host seven 44px targets", () => {
    // 7*44 + 6*3 + 8 = 334. This is arithmetic, not preference, and it is why the
    // floor is 360 and not 320.
    expect(7 * 44 + 6 * 3 + 8).toBe(334);
    expect(334).toBeGreaterThan(320);
  });

  it("keeps Arena available from Home, but never as a bottom tab", () => {
    expect(PRIMARY_NAV_ITEMS.some((item) => item.to === "/arena")).toBe(false);
    expect(PRIMARY_NAV_ITEMS[1].to).toBe("/sessions");
    const home = readFileSync(resolve(process.cwd(), "src/routes/_tabs.index.tsx"), "utf8");
    expect(home).toContain('to="/arena"');
    expect(MORE_NAV_ITEMS).toHaveLength(0);
  });

  it("the row separates its items rather than relying on no-overflow", () => {
    const src = readFileSync(NAV, "utf8");
    // A non-zero gap utility must be present on the list.
    expect(src).toMatch(/data-testid="bottom-nav-list"[\s\S]{0,400}gap-\[3px\]/);
    // justify-around distributes slack unevenly at seven items; between is explicit.
    expect(src).toMatch(/data-testid="bottom-nav-list"[\s\S]{0,400}justify-between/);
  });

  it("the label tracking is tight enough that seven uppercase labels do not push", () => {
    const src = readFileSync(NAV, "utf8");
    // 0.12em tracking on an uppercase label is what widened each item past its box.
    expect(src).not.toMatch(/tracking-\[0\.12em\][^"]*transition-colors/);
    expect(src).toMatch(/px-0[^"]*tracking-normal/);

    /*
     * The label size is a CEILING, not a pinned value. 9px was below the
     * smallest legible tab label; 10px is the measured maximum — rendered at
     * 375x812 with touch emulation, the widest label ("Sessions") measures
     * 47px inside a 50px item with scrollWidth == clientWidth, so nothing
     * clips and the nav stays 375px. 11px would overflow the item.
     */
    const match = src.match(/text-\[(\d+(?:\.\d+)?)px\][^"]*tracking-normal/);
    expect(match, "bottom-nav label must declare an explicit px size with tracking-normal").toBeTruthy();
    const px = Number(match![1]);
    // Exactly 10: below it the label stops being legible, above it the widest
    // label clips its 50px item. Both directions are failures.
    expect(px).toBe(10);
  });
});
