import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Static a11y/behavior contract for the /play auto-scrolling marquee.
 *
 * We don't render the full route (it pulls server fns + router context);
 * instead we assert the CSS contract that drives the three required
 * behaviors:
 *   1. hover pause
 *   2. focus-within pause (keyboard accessibility)
 *   3. prefers-reduced-motion disables the infinite animation entirely
 *
 * Plus: the FPS instrumentation hook is wired into the page.
 */
const playSrc = readFileSync(
  resolve(__dirname, "..", "routes", "play.tsx"),
  "utf8",
);

describe("/play marquee accessibility contract", () => {
  it("pauses on hover", () => {
    expect(playSrc).toMatch(
      /\.play-pillars:hover\s+\.play-pillars-track[\s\S]*animation-play-state:\s*paused/,
    );
  });

  it("pauses on focus-within (keyboard a11y)", () => {
    expect(playSrc).toMatch(
      /\.play-pillars:focus-within\s+\.play-pillars-track[\s\S]*animation-play-state:\s*paused/,
    );
  });

  it("disables infinite scrolling when prefers-reduced-motion: reduce", () => {
    expect(playSrc).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*\.play-pillars-track\s*\{[\s\S]*animation:\s*none\s*!important/,
    );
  });

  it("uses GPU-accelerated transform (no top/left animation)", () => {
    expect(playSrc).toMatch(/translate3d\(-?\d/);
    expect(playSrc).toMatch(/will-change:\s*transform/);
  });

  it("wires the FPS sampler for the marquee", () => {
    expect(playSrc).toMatch(/useMarqueeFps\(\s*["']play-pillars["']/);
  });

  it("exposes an aria-label on the marquee container", () => {
    expect(playSrc).toMatch(/aria-label="ILWIR values"/);
  });
});
