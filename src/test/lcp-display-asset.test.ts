import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * RT-06 — the 429KB PWA icon must not be the visual first-paint (LCP) asset.
 *
 * IntroSplash renders on EVERY route at most 176 CSS px. The display-size
 * WebP (192px, ~10KB) is the LCP image with an optimized PNG fallback; the
 * PWA 512 icon stays in the manifest for installation only.
 */
const PUB = join(process.cwd(), "public");

describe("RT-06 · display-size LCP asset, not the PWA icon", () => {
  it("display assets exist and are an order of magnitude smaller than the PWA icon", () => {
    const pwa = statSync(join(PUB, "icon-512.png")).size;
    const webp = join(PUB, "icon-192.display.webp");
    const png = join(PUB, "icon-192.display.png");
    expect(existsSync(webp)).toBe(true);
    expect(existsSync(png)).toBe(true);
    const webpBytes = statSync(webp).size;
    const pngBytes = statSync(png).size;
    expect(webpBytes).toBeLessThan(pwa / 10);
    expect(pngBytes).toBeLessThan(pwa / 4);
  });

  it("IntroSplash paints the display asset, never the PWA icon", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/intro/IntroSplash.tsx"),
      "utf8",
    );
    expect(src).toContain("/icon-192.display.webp");
    expect(src).toContain("/icon-192.display.png");
    expect(src).not.toContain("/icon-512.png");
  });

  it("arena header thumbnail uses the display PNG, not the PWA icon", () => {
    const src = readFileSync(
      join(process.cwd(), "src/routes/sessions_.$sessionId.arena.tsx"),
      "utf8",
    );
    expect(src).not.toContain("/icon-512.png");
  });
});
