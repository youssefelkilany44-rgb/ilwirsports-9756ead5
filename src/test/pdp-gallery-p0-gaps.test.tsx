/**
 * Spec 014 Wave 2 — PDP gallery P0 gaps (T-014-020..023).
 *
 * These pin the four named gaps against the EXISTING gallery. They are written
 * before the fix and are expected to fail until it lands:
 *
 *  T-014-022  boundary clamp — prev disabled at index 0, next at last.
 *             The shipped condition was `index === 0 && images.length <= 1`,
 *             which is unreachable whenever the arrows render at all
 *             (`showArrows` requires length > 1), so neither arrow ever
 *             disabled. A control that is silently inert is the exact defect
 *             013 T121 named.
 *  T-014-022  arrows are a desktop affordance (`showArrows` was width-blind).
 *  T-014-021  a thumb rail that scrolls must signpost the overflow.
 *  T-014-023  selecting a package with NO distinct media must keep the current
 *             frame — never blank, never reset to 0. The shipped resolver
 *             returned `0` for any url it could not find, which IS the reset.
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
        "store.product.playVideo": "Play product video",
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

// A null embla keeps the component on its non-embla fallback path, which is the
// path the clamp logic must still get right on its own.
vi.mock("embla-carousel-react", () => ({
  default: () => [vi.fn(), null],
}));

const IMAGES = [
  { url: "https://cdn.test/a.jpg", alt: "Kit — image 1" },
  { url: "https://cdn.test/b.jpg", alt: "Kit — image 2" },
  { url: "https://cdn.test/c.jpg", alt: "Kit — image 3" },
  { url: "https://cdn.test/d.jpg", alt: "Kit — image 4" },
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

describe("T-014-022 boundary clamp", () => {
  it("disables prev at index 0 and leaves next enabled", () => {
    render(<ProductGallery {...base} />);
    const prev = screen.getByLabelText("Previous image");
    const next = screen.getByLabelText("Next image");
    expect(prev).toBeDisabled();
    expect(next).not.toBeDisabled();
  });

  it("disables next at the last index and leaves prev enabled", () => {
    render(<ProductGallery {...base} activeExternalUrl={IMAGES[3].url} />);
    const prev = screen.getByLabelText("Previous image");
    const next = screen.getByLabelText("Next image");
    expect(next).toBeDisabled();
    expect(prev).not.toBeDisabled();
  });

  it("enables BOTH arrows in the middle of the set", () => {
    render(<ProductGallery {...base} activeExternalUrl={IMAGES[1].url} />);
    expect(screen.getByLabelText("Previous image")).not.toBeDisabled();
    expect(screen.getByLabelText("Next image")).not.toBeDisabled();
  });

  it("keeps arrows a desktop-only affordance", () => {
    render(<ProductGallery {...base} />);
    // Both arrow buttons must carry the desktop-only visibility class so the
    // mobile layout relies on swipe + the thumb rail, as designed.
    for (const name of ["Previous image", "Next image"]) {
      expect(screen.getByLabelText(name).className).toMatch(/hidden|md:/);
    }
  });
});

describe("T-014-023 package media focus", () => {
  it("focuses the matching image when a package selects one", () => {
    const { rerender } = render(<ProductGallery {...base} />);
    rerender(<ProductGallery {...base} activeExternalUrl={IMAGES[2].url} />);
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("3 / 4");
  });

  it("KEEPS the current frame when a package has no distinct media", () => {
    const { rerender } = render(<ProductGallery {...base} />);
    // Move to image 3 by selecting it.
    rerender(<ProductGallery {...base} activeExternalUrl={IMAGES[2].url} />);
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("3 / 4");

    // A package with no distinct media resolves to null. The gallery must NOT
    // snap back to 1 / 4 — that reset is the named 013 T122 negative control.
    rerender(<ProductGallery {...base} activeExternalUrl={null} />);
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("3 / 4");
  });

  it("never blanks the gallery when the focus url is unknown", () => {
    const { rerender } = render(<ProductGallery {...base} activeExternalUrl={IMAGES[1].url} />);
    rerender(<ProductGallery {...base} activeExternalUrl="https://cdn.test/not-in-set.jpg" />);
    expect(screen.getByTestId("pdp-gallery")).toBeInTheDocument();
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("2 / 4");
  });
});

describe("T-014-021 thumbnail rail completeness", () => {
  it("exposes the video AND every image in one rail", () => {
    const onSelect = vi.fn();
    render(
      <ProductGallery
        {...base}
        videoThumb={{
          poster: "https://cdn.test/poster.jpg",
          active: false,
          playLabel: "Play product video",
          onSelect,
        }}
      />,
    );
    const rail = screen.getByTestId("pdp-gallery-thumbs");
    // 4 images + 1 video thumb.
    expect(rail.querySelectorAll("button")).toHaveLength(5);
    fireEvent.click(screen.getByLabelText("Play product video"));
    expect(onSelect).toHaveBeenCalled();
  });

  it("signposts rail overflow without assuming a fixed visible thumbnail count", () => {
    render(<ProductGallery {...base} />);
    const rail = screen.getByTestId("pdp-gallery-thumbs");
    // jsdom reports 0 for both scrollWidth and clientWidth, so the component
    // must expose the signpost node in a way the real browser can fill. Assert
    // the hook exists rather than faking a layout the DOM cannot produce.
    Object.defineProperty(rail, "scrollWidth", { value: 800, configurable: true });
    Object.defineProperty(rail, "clientWidth", { value: 320, configurable: true });
    fireEvent.scroll(rail);
    expect(screen.getByTestId("pdp-thumb-overflow")).toHaveTextContent("Scroll for more images");
  });

  it("hides the overflow signpost when every thumb fits", () => {
    render(<ProductGallery {...base} />);
    const rail = screen.getByTestId("pdp-gallery-thumbs");
    Object.defineProperty(rail, "scrollWidth", { value: 320, configurable: true });
    Object.defineProperty(rail, "clientWidth", { value: 320, configurable: true });
    fireEvent.scroll(rail);
    expect(screen.queryByTestId("pdp-thumb-overflow")).not.toBeInTheDocument();
  });
});
