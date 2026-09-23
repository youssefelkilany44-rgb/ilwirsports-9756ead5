/**
 * Defect G (RELEASE-CRITICAL) — selecting the PDP video must not remove the
 * product images.
 *
 * ProductDetail used to render `{showVideoHero ? <ProductVideo/> :
 * <ProductGallery/>}`: choosing the video UNMOUNTED the whole gallery, so
 * every image thumbnail vanished with no way back to stills. The gallery now
 * stays mounted and the video plays inside it as a hero override —
 * selecting media changes the active frame ONLY, never the collection.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
        "store.product.playVideo": "Play product video",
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

const IMAGES = [
  { url: "https://cdn.test/a.jpg", alt: "Kit — image 1" },
  { url: "https://cdn.test/b.jpg", alt: "Kit — image 2" },
  { url: "https://cdn.test/c.jpg", alt: "Kit — image 3" },
];

const VIDEO = {
  poster: "https://cdn.test/poster.jpg",
  active: true,
  playLabel: "Play product video",
  onSelect: vi.fn(),
};

function videoMode(overrides = {}) {
  return {
    images: IMAGES,
    title: "Kit",
    webpSiblingOf: () => null,
    videoThumb: { ...VIDEO, onSelect: vi.fn() },
    activeExternalUrl: null,
    onSelectImage: vi.fn(),
    heroOverride: <div data-testid="pdp-video-player">video</div>,
    heroOverrideLabel: "Play product video",
    onExitOverride: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PDP video hero keeps the still collection (defect G)", () => {
  it("video active: hero override renders AND every still thumb stays", () => {
    render(<ProductGallery {...videoMode()} />);
    expect(screen.getByTestId("pdp-gallery-hero-video")).toBeInTheDocument();
    expect(screen.getByTestId("pdp-video-player")).toBeInTheDocument();
    // THE defect: all three still thumbs must survive video selection.
    const thumbs = screen.getAllByRole("button", { name: /Kit — image \d of 3/ });
    expect(thumbs.length).toBeGreaterThanOrEqual(3);
    expect(screen.getByTestId("pdp-gallery-thumbs")).toBeInTheDocument();
    // Video thumb present and pressed.
    expect(screen.getByRole("button", { name: "Play product video" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("selecting a still thumb notifies the parent (which exits video mode)", () => {
    const onSelectImage = vi.fn();
    render(<ProductGallery {...videoMode({ onSelectImage })} />);
    fireEvent.click(screen.getAllByRole("button", { name: /Kit — image \d of 3/ })[1]);
    expect(onSelectImage).toHaveBeenCalledWith(IMAGES[1].url);
  });

  it("every still remains selectable after video (video→still→still)", () => {
    const seen: string[] = [];
    const props = videoMode({ onSelectImage: (u: string) => seen.push(u) });
    const { rerender } = render(<ProductGallery {...props} />);
    // still #2, then back to video, then still #3 — collection never shrinks.
    fireEvent.click(screen.getAllByRole("button", { name: /Kit — image \d of 3/ })[1]);
    rerender(
      <ProductGallery
        {...props}
        heroOverride={null}
        heroOverrideLabel={null}
        activeExternalUrl={IMAGES[1].url}
      />,
    );
    expect(screen.getByTestId("pdp-gallery-hero-stills")).toBeInTheDocument();
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("2 / 3");
    rerender(<ProductGallery {...props} />);
    expect(screen.getByTestId("pdp-gallery-hero-video")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Kit — image \d of 3/ })[2]);
    expect(seen).toEqual([IMAGES[1].url, IMAGES[2].url]);
    expect(screen.getAllByRole("button", { name: /Kit — image \d of 3/ }).length).toBeGreaterThanOrEqual(3);
  });

  it("Escape in video mode exits to stills; Escape in still mode does nothing", () => {
    const onExitOverride = vi.fn();
    const { rerender } = render(<ProductGallery {...videoMode({ onExitOverride })} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onExitOverride).toHaveBeenCalledTimes(1);
    rerender(
      <ProductGallery
        {...videoMode({ onExitOverride })}
        heroOverride={null}
        heroOverrideLabel={null}
        onExitOverride={undefined}
      />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onExitOverride).toHaveBeenCalledTimes(1);
  });

  it("counter names the video in override mode and counts stills otherwise", () => {
    const { rerender } = render(<ProductGallery {...videoMode()} />);
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent(
      "Play product video",
    );
    rerender(
      <ProductGallery
        {...videoMode()}
        heroOverride={null}
        heroOverrideLabel={null}
        activeExternalUrl={IMAGES[0].url}
      />,
    );
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("1 / 3");
  });

  it("ProductDetail keeps the gallery mounted for video (source contract)", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/components/store/ProductDetail.tsx"),
      "utf8",
    );
    // The video plays inside the gallery shell, never instead of it.
    expect(src).toContain("heroOverride={");
    expect(src).toContain("onExitOverride=");
    // showVideoHero conditionals may only live INSIDE the gallery's props
    // (heroOverride / label / exit / thumb state) — never as a layout branch
    // that swaps the gallery out. The old defect was a `{showVideoHero ? (
    // <ProductVideo/> ) : ( <ProductGallery/> )}` branch at section level.
    const galleryStart = src.indexOf("<ProductGallery");
    expect(galleryStart).toBeGreaterThan(-1);
    // The gallery element closes at its own indent (12 spaces); inner
    // self-closes (ProductVideo, thumbs) sit deeper.
    const galleryEnd = src.indexOf("\n            />", galleryStart);
    expect(galleryEnd).toBeGreaterThan(galleryStart);
    const galleryBlock = src.slice(galleryStart, galleryEnd);
    expect(galleryBlock).toContain("heroOverride={");
    const outside = src.slice(0, galleryStart) + src.slice(galleryEnd);
    expect(outside).not.toMatch(/showVideoHero \? \(/);
    expect(outside).not.toContain("<ProductVideo");
  });
});
