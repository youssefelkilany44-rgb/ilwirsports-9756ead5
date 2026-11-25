/**
 * Spec 014 T-014-024 — responsive delivery ladder.
 *
 * Two halves:
 *  1. FILE facts — the generated rungs exist at the widths the true source
 *     supports, and NO upscaled rung exists. (This is the "never upscale"
 *     negative control the task names explicitly.)
 *  2. COMPONENT facts — the gallery emits truthful srcset/sizes and keeps a
 *     PNG fallback for media that is not ladder-managed.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ProductGallery } from "@/components/store/ProductGallery";

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      const map: Record<string, string> = {
        "store.product.galleryImageLabel": `${params?.title} — image ${params?.current} of ${params?.total}`,
        "store.product.galleryCounter": `${params?.current} / ${params?.total}`,
        "store.product.thumbnailsLabel": "Product images",
        "store.product.openViewer": "Open full-screen image viewer",
        "store.product.closeViewer": "Close viewer",
        "store.product.prevImage": "Previous image",
        "store.product.nextImage": "Next image",
        "store.product.viewerHint": "Tap to zoom",
        "store.product.moreThumbs": `+${params?.count} more`,
        "store.product.scrollThumbs": "Scroll for more images",
      };
      return map[key] ?? key;
    },
  }),
}));

vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => false,
}));
vi.mock("embla-carousel-react", () => ({
  default: () => [vi.fn(), null],
}));

const repo = path.resolve(import.meta.dirname, "../..");
const ASSET_DIR = path.join(repo, "public/store/ilwir-home-kit");
const SOURCES = ["signal-jersey", "match-kit", "complete-player-system", "system-accessories"];
const ELIGIBLE = [320, 480, 640, 960];
const MUST_NOT_EXIST = [1280, 1600, 2048];

afterEach(cleanup);

describe("T-014-024 file facts — the ladder on disk", () => {
  for (const name of SOURCES) {
    it(`${name}: every eligible rung exists as webp + avif`, () => {
      for (const w of ELIGIBLE) {
        for (const fmt of ["webp", "avif"]) {
          const p = path.join(ASSET_DIR, `${name}-${w}.${fmt}`);
          expect(fs.existsSync(p), `missing ${path.basename(p)}`).toBe(true);
          expect(fs.statSync(p).size).toBeGreaterThan(0);
        }
      }
    });

    it(`${name}: NEGATIVE CONTROL — no upscaled rung exists`, () => {
      // Source is 1254x1254. A 1280/1600/2048 derivative would be manufactured
      // resolution, which the task forbids and Baymard measures as worse than
      // no zoom at all.
      for (const w of MUST_NOT_EXIST) {
        for (const fmt of ["webp", "avif"]) {
          const p = path.join(ASSET_DIR, `${name}-${w}.${fmt}`);
          expect(fs.existsSync(p), `UPSCALED FILE PRESENT: ${path.basename(p)}`).toBe(false);
        }
      }
    });

    it(`${name}: source PNG is preserved`, () => {
      const p = path.join(ASSET_DIR, `${name}.png`);
      expect(fs.existsSync(p)).toBe(true);
      expect(fs.statSync(p).size).toBeGreaterThan(1_000_000);
    });
  }

  it("the four sources are genuinely 1254x1254, which is why 1280+ is refused", () => {
    for (const name of SOURCES) {
      const buf = fs.readFileSync(path.join(ASSET_DIR, `${name}.png`));
      expect(buf.readUInt32BE(16)).toBe(1254);
      expect(buf.readUInt32BE(20)).toBe(1254);
    }
  });
});

describe("T-014-024 component facts — truthful srcset", () => {
  const PNG = { url: "/store/ilwir-home-kit/signal-jersey.png", alt: "Jersey" };

  const base = {
    images: [PNG],
    title: "Kit",
    webpSiblingOf: () => null,
    videoThumb: null,
    activeExternalUrl: PNG.url,
    onSelectImage: vi.fn(),
  };

  it("emits AVIF and WebP sources carrying the ladder widths", () => {
    const { container } = render(<ProductGallery {...base} />);
    const sources = Array.from(container.querySelectorAll("source"));
    const avif = sources.find((s) => s.getAttribute("type") === "image/avif");
    const webp = sources.find((s) => s.getAttribute("type") === "image/webp");

    expect(avif).toBeTruthy();
    expect(webp).toBeTruthy();

    // AVIF: 320/480/640/960 rungs. Top rung is 960w — the ladder script
    // never emits a full-size AVIF (the source is 1254×1254 and a 1254 AVIF
    // sibling was never generated).
    const avifSrcset = avif!.getAttribute("srcset") ?? "";
    for (const w of ELIGIBLE) expect(avifSrcset).toContain(`${w}w`);
    expect(avifSrcset).toContain("960w");
    expect(avifSrcset).not.toContain("1254w");
    expect(avifSrcset).not.toContain("1280w");
    expect(avifSrcset).not.toContain("1600w");
    expect(avifSrcset).not.toContain("2048w");

    // WebP: 320/480/640/960 rungs + full-size 1254w top rung (the real
    // full-size sibling that already existed).
    const webpSrcset = webp!.getAttribute("srcset") ?? "";
    for (const w of ELIGIBLE) expect(webpSrcset).toContain(`${w}w`);
    expect(webpSrcset).toContain("1254w");
    expect(webpSrcset).not.toContain("1280w");
    expect(webpSrcset).not.toContain("1600w");
    expect(webpSrcset).not.toContain("2048w");
  });

  it("carries an honest sizes attribute", () => {
    const { container } = render(<ProductGallery {...base} />);
    const source = container.querySelector("source");
    expect(source?.getAttribute("sizes")).toBe("(max-width: 767px) 100vw, 50vw");
  });

  it("keeps the PNG as the <img> fallback", () => {
    const { container } = render(<ProductGallery {...base} />);
    const img = container.querySelector("picture img");
    expect(img?.getAttribute("src")).toBe(PNG.url);
  });

  it("non-ladder media gets NO srcset (no invented rungs)", () => {
    const jpg = { url: "https://cdn.test/legacy.jpg", alt: "Legacy" };
    const { container } = render(
      <ProductGallery {...base} images={[jpg]} activeExternalUrl={jpg.url} />,
    );
    expect(container.querySelectorAll("source")).toHaveLength(0);
    expect(container.querySelector("picture img")?.getAttribute("src")).toBe(jpg.url);
  });

  it.each([
    "https://x.supabase.co/storage/v1/object/public/store/signal-jersey.png",
    "https://x.supabase.co/storage/v1/render/image/public/store/signal-jersey.png",
    "https://x.supabase.co/storage/v1/object/public/store-assets/signal-jersey.png",
    "https://cdn.example/store/ilwir-home-kit/signal-jersey.png",
    "/store/ilwir-home-kit/admin-upload.png",
  ])("does not invent derivatives for uploaded/foreign media: %s", (url) => {
    const { container } = render(
      <ProductGallery {...base} images={[{ url, alt: "Uploaded" }]} activeExternalUrl={url} />,
    );
    expect(container.querySelectorAll("source")).toHaveLength(0);
    expect(container.querySelector("picture img")?.getAttribute("src")).toBe(url);
  });

  it("accepts the same bundled image on the canonical app origin", () => {
    const url = "https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.png";
    const { container } = render(
      <ProductGallery {...base} images={[{ url, alt: "Jersey" }]} activeExternalUrl={url} />,
    );
    expect(container.querySelector("source")?.getAttribute("srcset")).toContain("signal-jersey-320.avif");
  });
});
