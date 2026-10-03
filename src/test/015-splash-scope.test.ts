/**
 * Spec 015 T080 / FR-I01 — the launch cinematic is a PWA install moment.
 *
 * T080's acceptance: the splash plays only at `/` in standalone display mode on
 * a first launch, lasts at most 1200 ms, is decorative (no second H1), and
 * respects reduced-motion. This file pins those, plus the storage-tolerant
 * helpers the component reads.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  INTRO_SPLASH_PLAYED_KEY,
  isStandaloneDisplayMode,
  readIntroSplashPlayed,
  markIntroSplashPlayed,
  shouldPlayIntroSplash,
} from "@/lib/intro-splash-scope";

const SPLASH_SRC = readFileSync(
  resolve(process.cwd(), "src/components/intro/IntroSplash.tsx"),
  "utf8",
);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("T080 — scope: root + installed + first launch only", () => {
  it("the three conditions are all required", () => {
    expect(shouldPlayIntroSplash("/", { standalone: true, alreadyPlayed: false })).toBe(true);
    expect(shouldPlayIntroSplash("/", { standalone: false, alreadyPlayed: false })).toBe(false);
    expect(shouldPlayIntroSplash("/", { standalone: true, alreadyPlayed: true })).toBe(false);
    expect(shouldPlayIntroSplash("/store", { standalone: true, alreadyPlayed: false })).toBe(false);
  });

  it("a locale-prefixed root is still the root", () => {
    expect(shouldPlayIntroSplash("/en-my", { standalone: true, alreadyPlayed: false })).toBe(true);
    expect(shouldPlayIntroSplash("/en-my/store", { standalone: true, alreadyPlayed: false })).toBe(false);
  });
});

describe("T080 — duration cap", () => {
  it("the hard cap is at most 1200 ms", () => {
    const match = SPLASH_SRC.match(/const MAX_MS = (\d+);/);
    expect(match, "MAX_MS must be declared").not.toBeNull();
    expect(Number(match![1])).toBeLessThanOrEqual(1200);
  });

  it("the hard timeout is what actually hides the splash", () => {
    // The sequence must be bounded by the timer, not by the animation ending.
    expect(SPLASH_SRC).toContain("setTimeout(hide, MAX_MS)");
  });
});

describe("T080 — accessibility", () => {
  it("the splash contributes no second H1 to the page", () => {
    expect(SPLASH_SRC).not.toContain("<motion.h1");
    expect(SPLASH_SRC).not.toContain("<h1");
  });

  it("its headline is decorative and hidden from assistive tech", () => {
    const decorative = SPLASH_SRC.match(/<motion\.p[\s\S]{0,120}?aria-hidden="true"/);
    expect(decorative, "the splash headline must be aria-hidden").not.toBeNull();
  });

  it("respects reduced motion", () => {
    expect(SPLASH_SRC).toContain("useReducedMotion");
    // It must be read from the hook and used to change the rendering.
    const uses = SPLASH_SRC.match(/reducedMotion/g) ?? [];
    expect(uses.length).toBeGreaterThanOrEqual(2);
  });
});

describe("T080 — install-scoped persistence", () => {
  it("isStandaloneDisplayMode reads the standalone media query", () => {
    vi.stubGlobal("window", {
      matchMedia: (q: string) => ({ matches: q.includes("standalone") }),
      navigator: {},
    });
    expect(isStandaloneDisplayMode()).toBe(true);

    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: false }),
      navigator: {},
    });
    expect(isStandaloneDisplayMode()).toBe(false);
  });

  it("isStandaloneDisplayMode is false without a window (SSR)", () => {
    vi.stubGlobal("window", undefined);
    expect(isStandaloneDisplayMode()).toBe(false);
  });

  it("falls back to the iOS navigator.standalone flag", () => {
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true },
    });
    expect(isStandaloneDisplayMode()).toBe(true);
  });

  it("reads and writes one install-scoped key", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    });
    expect(readIntroSplashPlayed()).toBe(false);
    markIntroSplashPlayed();
    expect(store.get(INTRO_SPLASH_PLAYED_KEY)).toBe("1");
    expect(readIntroSplashPlayed()).toBe(true);
  });

  it("survives blocked storage instead of throwing (private mode)", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("blocked");
        },
        setItem: () => {
          throw new Error("blocked");
        },
      },
    });
    expect(readIntroSplashPlayed()).toBe(false);
    expect(() => markIntroSplashPlayed()).not.toThrow();
  });
});
