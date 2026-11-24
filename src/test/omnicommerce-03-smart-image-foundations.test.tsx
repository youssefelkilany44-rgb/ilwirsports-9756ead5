// @vitest-environment happy-dom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ log: vi.fn(), signed: null as string | null }));
vi.mock("@/lib/perf", () => ({ logImageLoad: mocks.log }));
vi.mock("@/lib/gallery-url", () => ({
  isGalleryMediaUrl: (src: string | null) => !!src?.includes("/gallery-media/"),
  useGalleryUrl: (src: string | null) => (src ? mocks.signed : null),
}));
import { SmartImage } from "@/components/SmartImage";

beforeEach(() => {
  mocks.log.mockClear();
  mocks.signed = null;
});
afterEach(cleanup);

describe("SmartImage prop updates with unchanged source", () => {
  it("updates style, accessibility and remaining image attributes without replacing the image", () => {
    const view = render(
      <SmartImage
        src="/cover.jpg"
        alt="Cover"
        style={{ objectFit: "cover" }}
        aria-label="Before"
        title="Old"
        draggable={false}
      />,
    );
    const image = view.getByRole("img");
    view.rerender(
      <SmartImage
        src="/cover.jpg"
        alt="Cover"
        style={{ objectFit: "contain" }}
        aria-label="After"
        title="New"
        draggable
      />,
    );
    expect(view.getByRole("img")).toBe(image);
    expect(image.style.objectFit).toBe("contain");
    expect(image.getAttribute("aria-label")).toBe("After");
    expect(image.getAttribute("title")).toBe("New");
    expect(image.getAttribute("draggable")).toBe("true");
  });

  it("uses current load and error callbacks, including a caller's fallback", () => {
    const previousLoad = vi.fn(),
      currentLoad = vi.fn(),
      previousError = vi.fn();
    const currentError = vi.fn((event: React.SyntheticEvent<HTMLImageElement>) => {
      event.currentTarget.src = "/approved-fallback.jpg";
    });
    const view = render(
      <SmartImage src="/cover.jpg" alt="Cover" onLoad={previousLoad} onError={previousError} />,
    );
    view.rerender(
      <SmartImage src="/cover.jpg" alt="Cover" onLoad={currentLoad} onError={currentError} />,
    );
    fireEvent.load(view.getByRole("img"));
    fireEvent.error(view.getByRole("img"));
    expect(previousLoad).not.toHaveBeenCalled();
    expect(previousError).not.toHaveBeenCalled();
    expect(currentLoad).toHaveBeenCalledOnce();
    expect(currentError).toHaveBeenCalledOnce();
    expect(view.getByRole("img").getAttribute("src")).toBe("/approved-fallback.jpg");
  });

  it("uses the current performance surface after a same-source update", () => {
    const view = render(<SmartImage src="/cover.jpg" alt="Cover" surface="store-grid" />);
    view.rerender(<SmartImage src="/cover.jpg" alt="Cover" surface="store-hero" />);
    fireEvent.load(view.getByRole("img"));
    expect(mocks.log).toHaveBeenCalledWith(expect.objectContaining({ surface: "store-hero" }));
  });

  it("preserves resolved private image URLs and caller error handling", () => {
    mocks.signed =
      "https://storage.example/storage/v1/object/sign/gallery-media/private.jpg?token=test-only";
    const onError = vi.fn();
    const view = render(
      <SmartImage
        src="https://storage.example/storage/v1/object/public/gallery-media/private.jpg"
        alt="Private photo"
        width={320}
        onError={onError}
      />,
    );
    expect(view.getByRole("img").getAttribute("src")).toBe(mocks.signed);
    expect(view.getByRole("img").getAttribute("srcset")).toBeNull();
    fireEvent.error(view.getByRole("img"));
    expect(onError).toHaveBeenCalledOnce();
  });
});
