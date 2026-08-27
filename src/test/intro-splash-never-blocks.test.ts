/**
 * The launch splash renders from the root layout over EVERY route. It was a
 * plain fixed inset-0 overlay with default pointer-events, so for the first
 * seconds of a session every tap in the app landed on the splash instead of
 * the UI — and in a tab that loaded hidden (a share-sheet link, a restored
 * session) throttled timers left it there indefinitely, invisible and
 * swallowing clicks. These lock the three guarantees that fix that.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const SOURCE = readFileSync(
  resolve(process.cwd(), "src/components/intro/IntroSplash.tsx"),
  "utf8",
);

describe("IntroSplash", () => {
  it("is a full-screen overlay — which is exactly why the rules below matter", () => {
    expect(SOURCE).toMatch(/fixed inset-0 z-\[200\]/);
  });

  it("never captures pointer events on any overlay root", () => {
    const roots = SOURCE.match(/className="[^"]*fixed inset-0 z-\[200\][^"]*"/g) ?? [];
    expect(roots.length).toBeGreaterThanOrEqual(2); // full + reduced-motion
    for (const root of roots) expect(root).toContain("pointer-events-none");
  });

  it("does not start the sequence in a tab that is hidden at mount", () => {
    expect(SOURCE).toContain('document.visibilityState === "hidden"');
  });

  it("skips to the fade on the first sign of real intent", () => {
    for (const evt of ["pointerdown", "keydown", "wheel", "touchstart"]) {
      expect(SOURCE).toContain(`"${evt}"`);
    }
    expect(SOURCE).toMatch(/addEventListener\(evt, skip/);
  });

  it("removes its listeners on unmount", () => {
    expect(SOURCE).toMatch(/removeEventListener\(evt, skip\)/);
  });

  it("still has a hard ceiling so it can never block forever", () => {
    expect(SOURCE).toMatch(/MAX_MS\s*=\s*\d+/);
    expect(SOURCE).toMatch(/setTimeout\(hide, MAX_MS\)/);
  });
});
