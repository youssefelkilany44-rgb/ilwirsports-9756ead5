/**
 * Deployed defect repair: PDP media thumbnail rail keyboard accessibility.
 *
 * Production Axe finding `scrollable-region-focusable` on the horizontally
 * scrollable `pdp-gallery-thumbs` rail — keyboard users could not focus (and
 * therefore scroll) the rail. The rail is now tabIndex=0 with the gallery's
 * existing amber-400 focus-visible ring; thumbnails stay individual buttons
 * and swipe/scroll physics are untouched.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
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

const base = {
  images: IMAGES,
  title: "Kit",
  webpSiblingOf: () => null,
  videoThumb: null,
  activeExternalUrl: IMAGES[0].url,
  onSelectImage: vi.fn(),
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PDP thumbnail rail keyboard access (scrollable-region-focusable)", () => {
  it("rail is focusable in tab order", () => {
    render(<ProductGallery {...base} />);
    const rail = screen.getByTestId("pdp-gallery-thumbs");
    expect(rail).toHaveAttribute("tabindex", "0");
  });

  it("rail keeps its meaningful accessible name", () => {
    render(<ProductGallery {...base} />);
    expect(screen.getByRole("group", { name: "Product images" })).toHaveAttribute(
      "data-testid",
      "pdp-gallery-thumbs",
    );
  });

  it("rail shows the gallery focus token (no one-off styling)", () => {
    render(<ProductGallery {...base} />);
    const rail = screen.getByTestId("pdp-gallery-thumbs");
    expect(rail.className).toMatch(/focus-visible:ring-2/);
    expect(rail.className).toMatch(/focus-visible:ring-amber-400/);
  });

  it("thumbnails remain individually operable buttons with selected state", () => {
    render(<ProductGallery {...base} />);
    const rail = screen.getByTestId("pdp-gallery-thumbs");
    const thumbs = rail.querySelectorAll("button");
    expect(thumbs.length).toBe(3);
    expect(screen.getByTestId("pdp-thumb-active")).toHaveAttribute("aria-pressed", "true");
  });

  it("swipe/scroll physics unchanged: native overflow rail, no touch hijack", () => {
    render(<ProductGallery {...base} />);
    const rail = screen.getByTestId("pdp-gallery-thumbs");
    expect(rail.className).toMatch(/overflow-x-auto/);
  });

  it("video/photo coexistence: video thumb operable, stills rail intact", () => {
    const onVideo = vi.fn();
    const onSelectImage = vi.fn();
    render(
      <ProductGallery
        {...base}
        onSelectImage={onSelectImage}
        videoThumb={{ poster: null, active: false, playLabel: "Play video", onSelect: onVideo }}
      />,
    );
    const rail = screen.getByTestId("pdp-gallery-thumbs");
    expect(rail).toHaveAttribute("tabindex", "0");
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    expect(onVideo).toHaveBeenCalledTimes(1);
    // Stills are one thumb tap away — collection untouched by video select.
    expect(rail.querySelectorAll("button").length).toBe(4);
    fireEvent.click(screen.getByTestId("pdp-thumb-active").parentElement!.children[2] as HTMLElement);
    expect(onSelectImage).toHaveBeenCalledWith(IMAGES[1].url);
  });
});
