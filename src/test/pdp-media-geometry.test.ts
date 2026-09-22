import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * RT-05 — one authoritative reserved-media aspect for the PDP hero.
 *
 * The PDP loading skeleton used aspect-[4/5] while the loaded gallery hero
 * is aspect-square: every load moved layout (production CLS ~0.208).
 * Skeleton, stills hero, and video-override hero must all resolve to the
 * same square box so media swaps never shift layout.
 */
const SRC = join(process.cwd(), "src/components/store");

function read(name: string): string {
  return readFileSync(join(SRC, name), "utf8");
}

describe("RT-05 · PDP media geometry is square everywhere", () => {
  it("loading skeleton reserves aspect-square like the gallery hero", () => {
    const detail = read("ProductDetail.tsx");
    expect(detail).toMatch(/data-testid="pdp-loading"[\s\S]{0,800}?aspect-square/);
    expect(detail).not.toMatch(/data-testid="pdp-loading"[\s\S]{0,800}?aspect-\[4\/5\]/);
  });

  it("gallery hero box is aspect-square with stills + override testids", () => {
    const gallery = read("ProductGallery.tsx");
    expect(gallery).toMatch(/aspect-square w-full overflow-hidden rounded-3xl/);
    expect(gallery).toContain('data-testid={heroOverride ? "pdp-gallery-hero-video" : "pdp-gallery-hero-stills"}');
  });

  it("video override renders inside the fixed hero box (never resizes it)", () => {
    const gallery = read("ProductGallery.tsx");
    const boxOpen = gallery.indexOf("aspect-square w-full overflow-hidden rounded-3xl");
    const overrideBranch = gallery.indexOf("{heroOverride ? (");
    expect(boxOpen).toBeGreaterThanOrEqual(0);
    expect(overrideBranch).toBeGreaterThan(boxOpen);
  });

  it("video frame defaults to a square box until the natural aspect is known", () => {
    const video = read("ProductVideo.tsx");
    expect(video).toContain('aspectRatio: "1 / 1"');
  });
});
