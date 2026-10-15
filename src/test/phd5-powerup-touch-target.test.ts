/**
 * PHD5-006 — 375px touch target + label-in-name for the Power-Up rail CTA.
 *
 * Live audit (Phase D5, 375px) measured the rail "Boost" button at 197x33,
 * below the 44px project minimum, and its aria-label read "Quick add" while
 * the visible text read "Boost" / "Sign in to activate" / "Added" (WCAG 2.5.3
 * label-in-name failure). This guard pins both fixes at source level, the same
 * way 015-ux-defects pins the rail copy.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const RAIL = readFileSync(resolve(process.cwd(), "src/components/store/PowerUpRail.tsx"), "utf8");

function railCtaBlock(): string {
  const start = RAIL.indexOf("ref={btnRef}");
  expect(start).toBeGreaterThan(-1);
  const end = RAIL.indexOf("</button>", start);
  return RAIL.slice(start, end);
}

describe("PHD5-006 Power-Up rail CTA", () => {
  it("meets the 44px minimum touch height", () => {
    const block = railCtaBlock();
    expect(block).toMatch(/\bmin-h-11\b|\bh-11\b/);
  });

  it("does not announce 'Quick add' while showing Boost / Sign in / Added", () => {
    const block = railCtaBlock();
    expect(block).not.toContain('aria-label={t("store.quickAdd.add")}');
  });

  it("keeps the guest copy (T084) intact", () => {
    expect(railCtaBlock()).toContain("Sign in to activate");
  });
});
