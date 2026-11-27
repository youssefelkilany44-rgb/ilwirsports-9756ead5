import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProductGallery, type ProductGalleryProps } from "@/components/store/ProductGallery";

// Keep the actual modal primitive and browser focus APIs. Only unrelated media
// physics, motion preference and translations are replaced in this DOM suite.
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      const labels: Record<string, string> = {
        "store.product.galleryImageLabel": `${params?.title} — image ${params?.current} of ${params?.total}`,
        "store.product.galleryCounter": `${params?.current} / ${params?.total}`,
        "store.product.thumbnailsLabel": "Product images",
        "store.product.openViewer": "Open full-screen image viewer",
        "store.product.closeViewer": "Close viewer",
        "store.product.prevImage": "Previous image",
        "store.product.nextImage": "Next image",
        "store.product.viewerHint": "Tap to zoom",
        "store.product.moreThumbs": `+${params?.count} more`,
      };
      return labels[key] ?? key;
    },
  }),
}));
vi.mock("@/hooks/use-motion-preference", () => ({ useMotionPreference: () => false }));
vi.mock("embla-carousel-react", () => ({ default: () => [vi.fn(), null] }));

const IMAGES = [
  { url: "https://cdn.test/a.jpg", alt: "Kit — image 1" },
  { url: "https://cdn.test/b.jpg", alt: "Kit — image 2" },
  { url: "https://cdn.test/c.jpg", alt: "Kit — image 3" },
  { url: "https://cdn.test/d.jpg", alt: "Kit — image 4" },
];
const base: ProductGalleryProps = {
  images: IMAGES,
  title: "Kit",
  webpSiblingOf: () => null,
  videoThumb: null,
  activeExternalUrl: IMAGES[0].url,
  onSelectImage: vi.fn(),
};

function Page({ gallery = base }: { gallery?: ProductGalleryProps | null }) {
  return (
    <>
      <button type="button">Before gallery</button>
      {gallery && <ProductGallery {...gallery} />}
      <button type="button">After gallery</button>
    </>
  );
}

// The modal library restores focus after its content unmounts. Flush that real
// zero-delay callback so an assertion cannot pass before a stale restore runs.
async function settleRestoration() {
  await act(async () => {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  });
}

function heroButton() {
  const button = screen
    .getByTestId("pdp-gallery-hero-stills")
    .querySelector<HTMLButtonElement>('button[aria-current="true"]');
  if (!button) throw new Error("Fixture has no active hero button");
  return button;
}

// Happy DOM's current TreeWalker skips the entire nested subtree for
// FILTER_SKIP instead of descending into it (DOM traversal contract). Radix
// uses FILTER_SKIP for layout wrappers when locating tabbable children.
// Detect that exact emulator defect, then adapt only the dialog's test walker.
// Real browsers and fixed DOM versions use their native implementation.
function adaptBrokenDialogTreeWalker(): () => void {
  const native = document.createTreeWalker.bind(document);
  const probe = document.createElement("div");
  probe.innerHTML = '<div><button tabindex="0">Nested control</button></div>';
  const probeWalker = native(probe, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) => node instanceof HTMLButtonElement
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
  });
  if (probeWalker.nextNode() instanceof HTMLButtonElement) return () => {};
  const originalDescriptor = Object.getOwnPropertyDescriptor(document, "createTreeWalker");
  Object.defineProperty(document, "createTreeWalker", {
    configurable: true,
    writable: true,
    value(root: Node, whatToShow?: number, filter?: NodeFilter | null): TreeWalker {
      if (!(root instanceof HTMLElement) || root.dataset.testid !== "pdp-viewer" ||
          whatToShow !== NodeFilter.SHOW_ELEMENT || !filter) {
        return native(root, whatToShow, filter);
      }
      const walker = native(root, whatToShow);
      const next = walker.nextNode.bind(walker);
      let rejected: Node | null = null;
      walker.nextNode = () => {
        let node: Node | null;
        while ((node = next())) {
          if (rejected?.contains(node)) continue;
          rejected = null;
          const decision = typeof filter === "function" ? filter(node) : filter.acceptNode(node);
          if (decision === NodeFilter.FILTER_ACCEPT) return node;
          if (decision === NodeFilter.FILTER_REJECT) rejected = node;
        }
        return null;
      };
      return walker;
    },
  });
  return () => {
    if (originalDescriptor) Object.defineProperty(document, "createTreeWalker", originalDescriptor);
    else Reflect.deleteProperty(document, "createTreeWalker");
  };
}

let previousOverflow: string;
let restoreTreeWalker: () => void;
beforeEach(() => {
  previousOverflow = document.body.style.overflow;
  restoreTreeWalker = adaptBrokenDialogTreeWalker();
});
afterEach(async () => {
  cleanup();
  await settleRestoration();
  document.body.style.overflow = previousOverflow;
  restoreTreeWalker();
  vi.clearAllMocks();
});

describe("PDP full-screen viewer focus", () => {
  it("contains the reproduced Shift+Tab from Close and restores the full-screen opener on Escape", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Next image" }));
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("2 / 4");
    const opener = screen.getByRole("button", { name: "Open full-screen image viewer" });
    await user.click(opener);
    const dialog = screen.getByRole("dialog", { name: "Kit — image 2 of 4" });
    expect(within(dialog).getByRole("button", { name: "Close viewer" })).toHaveFocus();

    await user.tab({ shift: true });
    expect(within(dialog).getByRole("button", { name: "Next image" })).toHaveFocus();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(opener).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("2 / 4");
  });

  it("delegates boundary Tab to the installed modal focus scope", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    const dialog = screen.getByRole("dialog");
    const close = within(dialog).getByRole("button", { name: "Close viewer" });
    const previous = within(dialog).getByRole("button", { name: "Previous image" });
    const next = within(dialog).getByRole("button", { name: "Next image" });
    for (const control of [close, previous, next]) expect(control.tabIndex).toBe(0);
    // Actual keydown event: Radix must prevent browser-default at the edges.
    const backwards = new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true });
    close.dispatchEvent(backwards);
    expect(backwards.defaultPrevented).toBe(true);
    expect(next).toHaveFocus();
    const forwards = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    next.dispatchEvent(forwards);
    expect(forwards.defaultPrevented).toBe(true);
    expect(close).toHaveFocus();
  });

  it("cycles forward from Close through both viewer arrows and back to Close", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    const dialog = screen.getByRole("dialog");
    const close = within(dialog).getByRole("button", { name: "Close viewer" });
    await user.tab();
    expect(within(dialog).getByRole("button", { name: "Previous image" })).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByRole("button", { name: "Next image" })).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
  });

  it("keeps both Tab directions on Close when there is only one image", async () => {
    const user = userEvent.setup();
    render(<Page gallery={{ ...base, images: [IMAGES[0]] }} />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    const close = within(screen.getByRole("dialog")).getByRole("button", { name: "Close viewer" });
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
  });

  it("restores the actual clicked hero even when the browser did not focus it before click", async () => {
    const user = userEvent.setup();
    render(<Page />);
    screen.getByRole("button", { name: "Before gallery" }).focus();
    const opener = heroButton();
    // fireEvent deliberately leaves focus on the preceding control, as can
    // happen for pointer activation. The click target is still the opener.
    fireEvent.click(opener);
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Close viewer" }),
    ).toHaveFocus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it.each(["{Enter}", " "])("returns to a hero opened with %s", async (key) => {
    const user = userEvent.setup();
    render(<Page />);
    const opener = heroButton();
    opener.focus();
    await user.keyboard(key);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it.each(["close button", "history back"])(
    "restores the opener and previous scroll style on %s",
    async (method) => {
      const user = userEvent.setup();
      document.body.style.overflow = "auto";
      render(<Page />);
      const opener = screen.getByRole("button", { name: "Open full-screen image viewer" });
      await user.click(opener);
      expect(document.body.style.overflow).toBe("hidden");
      if (method === "close button") {
        await user.click(
          within(screen.getByRole("dialog")).getByRole("button", { name: "Close viewer" }),
        );
      } else {
        fireEvent.popState(window);
      }
      await waitFor(() => expect(opener).toHaveFocus());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.body.style.overflow).toBe("auto");
    },
  );

  it("preserves focus on a viewer arrow while changing images and using arrow keys", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    const dialog = screen.getByRole("dialog");
    const next = within(dialog).getByRole("button", { name: "Next image" });
    await user.click(next);
    expect(within(dialog).getByRole("status")).toHaveTextContent("2 / 4");
    expect(next).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(within(dialog).getByRole("status")).toHaveTextContent("3 / 4");
    expect(next).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(within(dialog).getByRole("status")).toHaveTextContent("2 / 4");
    expect(next).toHaveFocus();
  });

  it("preserves the viewer across freshly allocated arrays with identical ordered image URLs", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    const dialog = screen.getByRole("dialog");
    const next = within(dialog).getByRole("button", { name: "Next image" });
    await user.click(next);
    rerender(
      <Page
        gallery={{
          ...base,
          images: IMAGES.map((image) => ({ ...image })),
          activeExternalUrl: IMAGES[1].url,
        }}
      />,
    );
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(within(dialog).getByRole("status")).toHaveTextContent("2 / 4");
    expect(next).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    rerender(
      <Page
        gallery={{
          ...base,
          images: IMAGES.map((image) => ({ ...image })),
          activeExternalUrl: IMAGES[2].url,
        }}
      />,
    );
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(within(dialog).getByRole("status")).toHaveTextContent("3 / 4");
    expect(next).toHaveFocus();
  });

  it("contains focus when zoom removes the focused arrow and when controls return", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    const dialog = screen.getByRole("dialog");
    within(dialog).getByRole("button", { name: "Next image" }).focus();
    const image = within(dialog).getByRole("img", { name: IMAGES[0].alt });
    const close = within(dialog).getByRole("button", { name: "Close viewer" });
    fireEvent.click(image);
    expect(close).toHaveFocus();
    expect(image.style.transform).not.toMatch(/NaN|Infinity/);
    expect(within(dialog).queryByRole("button", { name: "Next image" })).not.toBeInTheDocument();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
    fireEvent.click(image);
    await user.tab();
    expect(within(dialog).getByRole("button", { name: "Previous image" })).toHaveFocus();
  });

  it("redirects an attempted background focus back into the open dialog", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const background = screen.getByRole("button", { name: "After gallery" });
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    const dialog = screen.getByRole("dialog");
    act(() => background.focus());
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(background).not.toHaveFocus();
  });

  it.each(["hidden", "disabled"] as const)(
    "uses the active hero when the original opener becomes %s",
    async (condition) => {
      const user = userEvent.setup();
      render(<Page />);
      const opener = screen.getByRole<HTMLButtonElement>("button", {
        name: "Open full-screen image viewer",
      });
      const fallback = heroButton();
      await user.click(opener);
      opener[condition] = true;
      await user.keyboard("{Escape}");
      await waitFor(() => expect(fallback).toHaveFocus());
    },
  );

  it("closes for a replacement collection and does not resurrect an earlier viewer on A-B-A", async () => {
    const user = userEvent.setup();
    document.body.style.overflow = "auto";
    const { rerender } = render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    const replacement = [{ url: "https://cdn.test/replacement.jpg", alt: "Another product" }];
    rerender(
      <Page
        gallery={{
          ...base,
          title: "Another product",
          images: replacement,
          activeExternalUrl: replacement[0].url,
        }}
      />,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await settleRestoration();
    expect(document.body.style.overflow).toBe("auto");
    rerender(<Page />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes and releases scroll ownership when the image collection becomes empty", async () => {
    const user = userEvent.setup();
    document.body.style.overflow = "scroll";
    const { rerender } = render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    rerender(<Page gallery={{ ...base, images: [], activeExternalUrl: null }} />);
    await settleRestoration();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("scroll");
    expect(screen.getByRole("img", { name: "Kit" })).toHaveFocus();
    rerender(<Page />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes when a video replaces the hero and restores focus to an available gallery control", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Page />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    rerender(
      <Page gallery={{ ...base, heroOverride: <button type="button">Pause video</button> }} />,
    );
    await waitFor(() => expect(screen.getByTestId("pdp-thumb-active")).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pause video" })).toBeInTheDocument();
  });

  it("does not steal focus from the next page after the gallery unmounts", async () => {
    const user = userEvent.setup();
    const onSelectImage = vi.fn();
    document.body.style.overflow = "auto";
    const { rerender } = render(<Page gallery={{ ...base, onSelectImage }} />);
    await user.click(screen.getByRole("button", { name: "Open full-screen image viewer" }));
    rerender(<Page gallery={null} />);
    const destination = screen.getByRole("button", { name: "After gallery" });
    destination.focus();
    await settleRestoration();
    expect(destination).toHaveFocus();
    expect(document.body.style.overflow).toBe("auto");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.popState(window);
    expect(onSelectImage).not.toHaveBeenCalled();
    expect(destination).toHaveFocus();
  });

  it("does not let delayed restoration from a closed viewer steal focus from a new session", async () => {
    const user = userEvent.setup();
    render(<Page />);
    const opener = screen.getByRole("button", { name: "Open full-screen image viewer" });
    await user.click(opener);
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Close viewer" }),
    );
    // Reopen before the previous modal's deferred unmount autofocus fires.
    fireEvent.click(opener);
    await settleRestoration();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Close viewer" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("keeps the announced index within the replacement collection", async () => {
    const user=userEvent.setup();
    const {rerender}=render(<Page gallery={{...base,activeExternalUrl:IMAGES[3].url}}/>);
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("4 / 4");
    await user.click(screen.getByRole("button",{name:"Open full-screen image viewer"}));
    rerender(<Page gallery={{...base,images:IMAGES.slice(0,1),activeExternalUrl:null}}/>);
    await settleRestoration();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("pdp-gallery-counter")).toHaveTextContent("1 / 1");
    expect(heroButton()).toBeInTheDocument();
  });

  it("keeps modal focus and restoration correct through root StrictMode effect replay", async () => {
    const user = userEvent.setup();
    render(
      <StrictMode>
        <Page />
      </StrictMode>,
    );
    const opener = screen.getByRole("button", { name: "Open full-screen image viewer" });
    await user.click(opener);
    await settleRestoration();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Close viewer" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
