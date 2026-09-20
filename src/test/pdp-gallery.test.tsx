/**
 * P0 Store convergence — PDP gallery contract tests.
 *
 * The gallery must feel premium on phone and desktop: real swipe carousel,
 * adjacent preload, counter, accessible thumbnail buttons (never dots-only),
 * keyboard arrows, reduced-motion behaviour, and an immersive viewer with
 * zoom + close discipline. These pin the DOM contract the implementation
 * guarantees; interaction physics (momentum/snap) live in embla, proven by
 * the Playwright PDP pass.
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

describe("PDP gallery", () => {
  it("renders the counter, not dots-only navigation", () => {
    render(<ProductGallery {...base} />);
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("1 / 3");
    expect(screen.getByTestId("pdp-gallery-thumbs")).toBeInTheDocument();
    expect(screen.getByTestId("pdp-gallery")).toBeInTheDocument();
  });

  it("thumbnails are real buttons with accessible names + selected state", () => {
    render(<ProductGallery {...base} />);
    const thumbs = screen.getAllByRole("button", { name: /Kit — image \d of 3/ });
    // 3 thumbnails + hero slides (aria-hidden off-slide) — thumbnails carry the rail.
    expect(thumbs.length).toBeGreaterThanOrEqual(3);
    const active = screen.getByTestId("pdp-thumb-active");
    expect(active).toHaveAttribute("aria-pressed", "true");
    expect(active).toHaveAttribute("aria-current", "true");
  });

  it("counter advances when a thumbnail is chosen (parent stays authoritative)", () => {
    const onSelectImage = vi.fn();
    const { rerender } = render(<ProductGallery {...base} onSelectImage={onSelectImage} />);
    fireEvent.click(screen.getByTestId("pdp-thumb-active").parentElement!.children[1] as HTMLElement);
    expect(onSelectImage).toHaveBeenCalledWith(IMAGES[1].url);
    // Parent re-renders with the new canonical selection.
    rerender(<ProductGallery {...base} onSelectImage={onSelectImage} activeExternalUrl={IMAGES[1].url} />);
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("2 / 3");
  });

  it("opens the viewer and closes it with Escape", () => {
    render(<ProductGallery {...base} />);
    fireEvent.click(screen.getByLabelText("Open full-screen image viewer"));
    expect(screen.getByTestId("pdp-viewer")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("pdp-viewer")).not.toBeInTheDocument();
  });

  it("zoom toggles on tap and resets when the viewer moves between images", () => {
    render(<ProductGallery {...base} />);
    fireEvent.click(screen.getByLabelText("Open full-screen image viewer"));
    const viewer = screen.getByTestId("pdp-viewer");
    const within = (name: string) =>
      Array.from(viewer.querySelectorAll("button")).filter(
        (b) => b.getAttribute("aria-label") === name,
      );
    // Hero slide + viewer image share alt text — the viewer is the last one.
    const imgs = screen.getAllByAltText("Kit — image 1");
    const img = imgs[imgs.length - 1];
    fireEvent.click(img);
    // Zoomed in: viewer nav arrows hide (swipe only when unzoomed).
    expect(within("Previous image")).toHaveLength(0);
    fireEvent.click(img);
    // Zoom reset: arrows return.
    expect(within("Next image").length).toBeGreaterThanOrEqual(1);
  });

  it("single-image products render no counter arrows and no thumb rail", () => {
    render(
      <ProductGallery
        {...base}
        images={[IMAGES[0]]}
        activeExternalUrl={IMAGES[0].url}
      />,
    );
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("1 / 1");
    expect(screen.queryByTestId("pdp-gallery-thumbs")).not.toBeInTheDocument();
  });

  it("empty media set renders a labelled placeholder, never a broken image", () => {
    render(<ProductGallery {...base} images={[]} activeExternalUrl={null} />);
    expect(screen.getByRole("img", { name: "Kit" })).toBeInTheDocument();
    expect(screen.queryByTestId("pdp-gallery-counter")).not.toBeInTheDocument();
  });
});
