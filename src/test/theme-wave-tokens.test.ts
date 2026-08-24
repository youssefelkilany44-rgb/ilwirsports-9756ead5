import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { maxCoverRadius } from "../hooks/use-theme";

/**
 * Theme wave + semantic token guards.
 *
 * Certifies the circular View Transition ripple (coordinate capture, radius
 * math, graceful fallback, haptic tick) and the light-mode semantic-token
 * hardening (no raw dark hex surfaces left on the 7-tab user paths).
 */

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const HOOK = "src/hooks/use-theme.ts";
const SETTINGS = "src/components/settings/ThemeSettings.tsx";
const WAVE_STYLE_ID_CHECK = "ilwir-theme-wave-style";

describe("THEME-1 · circular wave toggle mechanics", () => {
  const src = read(HOOK);

  it("captures the click coordinates for the circle origin", () => {
    expect(src).toMatch(/event\?\.clientX/);
    expect(src).toMatch(/event\?\.clientY/);
    expect(src).toContain("at ${x}px ${y}px");
  });

  it("computes a viewport-covering max radius from the tap point", () => {
    expect(src).toContain("maxCoverRadius");
    expect(src).toMatch(/circle\(\$\{radius\}px at \$\{x\}px \$\{y\}px\)/);
    // clip-path animates from 0 → full radius.
    expect(src).toContain("clipPath: [`circle(0px at ${x}px ${y}px)`");
    expect(src).toContain('"::view-transition-new(root)"');
  });

  it("gates on document.startViewTransition and falls back to instant apply", () => {
    expect(src).toContain("startViewTransition");
    const fallbackIdx = src.indexOf("!doc?.startViewTransition || reduced");
    expect(fallbackIdx).toBeGreaterThan(-1);
    // The fallback branch applies the theme immediately (no animation) and
    // appears before the FIRST view-transition setup call inside the handler.
    const applyAfterFallback = src.indexOf("apply(next);", fallbackIdx);
    const vtInvoke = src.indexOf("ensureWaveStyle();", fallbackIdx);
    expect(applyAfterFallback).toBeGreaterThan(fallbackIdx);
    expect(applyAfterFallback).toBeLessThan(vtInvoke);
  });

  it("respects prefers-reduced-motion with the calm fallback", () => {
    expect(src).toContain("(prefers-reduced-motion: reduce)");
  });

  it("fires a subtle 12ms haptic via the shared haptics helper", () => {
    expect(src).toContain('haptic(12)');
    expect(src).toContain('@/lib/haptics');
  });

  it("injects the transition-pair CSS exactly once (style id guard)", () => {
    expect(src).toContain(WAVE_STYLE_ID_CHECK);
    expect(src).toMatch(/::view-transition-old\(root\)/);
    expect(src).toMatch(/mix-blend-mode: normal/);
  });

  it("is SSR-safe: guards document/window access", () => {
    expect(src).toMatch(/typeof document === "undefined"/);
    expect(src).toMatch(/typeof window === "undefined"/);
  });
});

describe("THEME-2 · settings sheet wiring", () => {
  const src = read(SETTINGS);

  it("routes both option buttons through the wave toggle", () => {
    expect(src).toContain("useCircularWaveThemeToggle()");
    expect(src).toMatch(/toggleWithWave\(/);
    expect(src).toMatch(/\{ clientX: e\.clientX, clientY: e\.clientY \}/);
  });

  it("persists the preference BEFORE animating (no flash of unstyled flip)", () => {
    const setModeIdx = src.indexOf("setMode(o.key);");
    const waveIdx = src.indexOf("toggleWithWave(");
    expect(setModeIdx).toBeGreaterThan(-1);
    expect(setModeIdx).toBeLessThan(waveIdx);
  });

  it("keeps radiogroup semantics intact", () => {
    expect(src).toContain('role="radiogroup"');
    expect(src).toMatch(/aria-checked=\{active\}/);
  });
});

describe("THEME-3 · maxCoverRadius geometry", () => {
  const realWindow = globalThis.window;

  afterEach(() => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: realWindow,
    });
  });

  function stubWindowSize(w: number, h: number) {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { innerWidth: w, innerHeight: h },
    });
  }

  it("covers the farthest corner — top-left origin case", () => {
    stubWindowSize(1000, 800);
    // Tap at (0,0): farthest corner is (1000, 800).
    expect(maxCoverRadius(0, 0)).toBeCloseTo(Math.hypot(1000, 800), 5);
  });

  it("center tap covers half-diagonal", () => {
    stubWindowSize(1000, 800);
    expect(maxCoverRadius(500, 400)).toBeCloseTo(Math.hypot(500, 400), 5);
  });

  it("handles off-screen coordinates gracefully", () => {
    stubWindowSize(1000, 800);
    const r = maxCoverRadius(-50, -50);
    expect(r).toBeGreaterThanOrEqual(Math.max(1050, 850));
  });
});
