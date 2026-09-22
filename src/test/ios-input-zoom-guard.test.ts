import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * P2 — iOS Safari zooms the viewport whenever a focused text control's
 * font-size is below 16px, reflowing the page mid-typing. `.input`
 * (0.875rem) and `.premium-input` (0.9rem) both sat under the threshold.
 * Both now carry a mobile-only 16px guard; desktop density is unchanged.
 */
const CSS = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");

describe("P2 · sub-16px inputs are guarded on mobile", () => {
  it("both shared input classes declare 16px under a max-width guard", () => {
    const guards = [
      ...CSS.matchAll(
        /@media\s*\(max-width:\s*640px\)\s*\{\s*\.(input|premium-input)\s*\{\s*font-size:\s*16px;/g,
      ),
    ].map((m) => m[1]);
    expect(guards).toContain("input");
    expect(guards).toContain("premium-input");
  });

  it("desktop base sizes are untouched", () => {
    expect(CSS).toMatch(/\.input\s*\{[^}]*font-size:\s*0\.875rem;/);
    expect(CSS).toMatch(/\.premium-input\s*\{[^}]*font-size:\s*0\.9rem;/);
  });

  it("the guard is mobile-only, never a global bump", () => {
    // Every 16px rule for these classes must live inside an @media (max-width) block.
    for (const cls of ["input", "premium-input"]) {
      const re = new RegExp(`\\.${cls}\\s*\\{\\s*font-size:\\s*16px;`, "g");
      let m: RegExpExecArray | null;
      while ((m = re.exec(CSS))) {
        const before = CSS.slice(0, m.index);
        const mediaStart = before.lastIndexOf("@media (max-width: 640px)");
        const mediaEnd = before.lastIndexOf("}"); // closed by a later rule otherwise
        const opens = (CSS.slice(mediaStart, m.index).match(/\{/g) ?? []).length;
        const closes = (CSS.slice(mediaStart, m.index).match(/\}/g) ?? []).length;
        expect(mediaStart, `${cls} 16px rule must be inside the mobile media query`).toBeGreaterThan(-1);
        expect(opens - closes, `${cls} 16px rule must be nested inside the media query`).toBe(1);
        expect(mediaEnd).toBeDefined();
      }
    }
  });
});
