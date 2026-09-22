import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * P2 (documented, NOT release-blocking) — the Google Fonts stylesheet is
 * render-blocking: it sits before appCss in the root head. It already
 * carries display=swap and both origins are preconnected, so text paints
 * with fallbacks instead of staying invisible. Moving it off the critical
 * path needs an onload-swap link (or self-hosting), which is a font-loading
 * change the owner deferred past this release rather than risk a flash of
 * unstyled text in Phase 8. This test pins the two mitigations that ARE in
 * place so a future edit cannot silently drop them.
 */
const ROOT = readFileSync(join(process.cwd(), "src/routes/__root.tsx"), "utf8");

describe("P2 · font loading keeps its current mitigations", () => {
  it("preconnects both font origins", () => {
    expect(ROOT).toContain('rel: "preconnect", href: "https://fonts.googleapis.com"');
    expect(ROOT).toContain('href: "https://fonts.gstatic.com"');
  });

  it("the stylesheet requests display=swap", () => {
    const m = ROOT.match(/fonts\.googleapis\.com\/css2\?[^"]+/);
    expect(m).toBeTruthy();
    expect(m![0]).toContain("display=swap");
  });

  it("the app stylesheet link stays inside the same head links array", () => {
    const linksAt = ROOT.indexOf("links: [");
    const fontAt = ROOT.indexOf("fonts.googleapis.com/css2");
    const appLinkAt = ROOT.indexOf('rel: "stylesheet", href: appCss');
    expect(linksAt).toBeGreaterThan(-1);
    expect(fontAt).toBeGreaterThan(linksAt);
    expect(appLinkAt).toBeGreaterThan(fontAt);
  });
});
