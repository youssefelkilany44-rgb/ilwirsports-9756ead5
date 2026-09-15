import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  BOTTOM_NAV_HEIGHT_VAR,
  publishBottomNavHeight,
  releaseBottomNavHeight,
} from "@/lib/layout/bottom-nav-height";

/**
 * Measured on the deployed site, 2026-09-06, viewport 375x812:
 *
 *   bottom nav          height  75px  (top 738)
 *   PDP sticky Buy bar  height 106px  (top 620, bottom 726, css bottom 86px)
 *   real gap ................. 12px
 *   --action-bar-gap ......... 18px
 *
 * The token said 68px. Every sticky offset in the app derives from it, so one
 * wrong constant moved every floating bar on every route 7px into the tabs.
 */
const MEASURED_NAV_PX = 75;
const DECLARED_CONSTANT_PX = 68;

function fakeRoot(initial: Record<string, string> = {}) {
  const values: Record<string, string> = { ...initial };
  return {
    values,
    style: {
      setProperty: (k: string, v: string) => {
        values[k] = v;
      },
      getPropertyValue: (k: string) => values[k] ?? "",
      removeProperty: (k: string) => {
        delete values[k];
      },
    },
  };
}

describe("--bottom-nav-h is measured, not guessed", () => {
  it("publishes the nav's real rendered height", () => {
    const root = fakeRoot();
    const written = publishBottomNavHeight({ offsetHeight: MEASURED_NAV_PX }, root);
    expect(written).toBe("75px");
    expect(root.values[BOTTOM_NAV_HEIGHT_VAR]).toBe("75px");
    // The whole point: it does not agree with the constant it replaces.
    expect(root.values[BOTTOM_NAV_HEIGHT_VAR]).not.toBe(`${DECLARED_CONSTANT_PX}px`);
  });

  it("does not add the safe-area inset a second time", () => {
    // offsetHeight already includes the nav's own pb-[calc(env(safe-area-inset-bottom)+0.5rem)].
    // Adding the inset again is how the original constant double-counted.
    const root = fakeRoot();
    publishBottomNavHeight({ offsetHeight: 109 }, root); // 75 + a 34px notch inset
    expect(root.values[BOTTOM_NAV_HEIGHT_VAR]).toBe("109px");
  });

  it("ignores sub-pixel churn so a ResizeObserver cannot thrash layout", () => {
    const root = fakeRoot({ [BOTTOM_NAV_HEIGHT_VAR]: "75px" });
    expect(publishBottomNavHeight({ offsetHeight: 75.4 }, root)).toBeNull();
    expect(publishBottomNavHeight({ offsetHeight: 75 }, root)).toBeNull();
  });

  it("does write when the height really moves — rotation, font scale, RTL wrap", () => {
    // NEGATIVE CONTROL for the test above: without this, a function that never
    // writes anything would pass.
    const root = fakeRoot({ [BOTTOM_NAV_HEIGHT_VAR]: "75px" });
    expect(publishBottomNavHeight({ offsetHeight: 92 }, root)).toBe("92px");
  });

  it("refuses a zero or absent measurement rather than collapsing the offset", () => {
    const root = fakeRoot({ [BOTTOM_NAV_HEIGHT_VAR]: "75px" });
    expect(publishBottomNavHeight(null, root)).toBeNull();
    expect(publishBottomNavHeight({ offsetHeight: 0 }, root)).toBeNull();
    // A collapsed nav height would drop every sticky bar onto the tab bar.
    expect(root.values[BOTTOM_NAV_HEIGHT_VAR]).toBe("75px");
  });

  it("releases the token so a route without tabs stops reserving their space", () => {
    const root = fakeRoot({ [BOTTOM_NAV_HEIGHT_VAR]: "75px" });
    releaseBottomNavHeight(root);
    expect(root.values[BOTTOM_NAV_HEIGHT_VAR]).toBeUndefined();
  });
});

describe("the stylesheet keeps a usable fallback for first paint", () => {
  const css = readFileSync("src/styles.css", "utf8");

  it("still declares --bottom-nav-h, since SSR paints before the nav can measure", () => {
    expect(css).toMatch(/--bottom-nav-h:\s*calc\(/);
  });

  it("every sticky offset still derives from the one token", () => {
    // If a future offset hardcodes its own number, this fix stops covering it.
    for (const token of ["--action-bar-offset", "--fab-offset", "--composer-offset"]) {
      const decl = css.slice(css.indexOf(`${token}:`), css.indexOf(`${token}:`) + 220);
      expect(decl, `${token} must derive from --bottom-nav-h`).toContain("var(--bottom-nav-h)");
    }
  });
});

describe("the nav wires the measurement up", () => {
  const src = readFileSync("src/components/layout/BottomNav.tsx", "utf8");

  it("observes its own size rather than reading once", () => {
    expect(src).toContain("publishBottomNavHeight");
    expect(src).toContain("ResizeObserver");
    expect(src).toContain("releaseBottomNavHeight");
  });

  it("rebinds measurement when the PDP hides or restores the nav", () => {
    expect(src).toContain('const isPdp = path.startsWith("/product/")');
    expect(src).toContain("if (isPdp || typeof ResizeObserver === \"undefined\")");
    expect(src).toMatch(/\}, \[isPdp\]\);/);
    expect(src).toContain("if (!el) {");
  });

  it("stays below the overlay layer so sheets and dialogs still win", () => {
    expect(src).toContain("z-[var(--z-nav,40)]");
  });
});
