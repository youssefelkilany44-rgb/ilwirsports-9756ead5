import { describe, expect, it } from "vitest";
import { imgProps } from "@/lib/img";
import {
  bundledStoreLadderSrcSet,
  isBundledStoreLadderImage,
} from "@/lib/store-media-ladder";

const JERSEY = "/store/ilwir-home-kit/signal-jersey.png";
const SB =
  "https://x.supabase.co/storage/v1/object/public/store-assets/products/a-duas-promo.webp";

describe("bundled store image ladder srcset", () => {
  it("only applies to the four bundled ladder images", () => {
    expect(isBundledStoreLadderImage(JERSEY)).toBe(true);
    expect(isBundledStoreLadderImage("/store/ilwir-home-kit/other.png")).toBe(false);
    expect(bundledStoreLadderSrcSet("/store/ilwir-home-kit/other.png")).toBeNull();
    expect(bundledStoreLadderSrcSet(SB)).toBeNull();
  });

  it("builds the webp ladder with a truthful top rung", () => {
    const srcSet = bundledStoreLadderSrcSet(JERSEY, "webp");
    expect(srcSet).toContain("/store/ilwir-home-kit/signal-jersey-320.webp 320w");
    expect(srcSet).toContain("/store/ilwir-home-kit/signal-jersey-480.webp 480w");
    expect(srcSet).toContain("/store/ilwir-home-kit/signal-jersey-640.webp 640w");
    expect(srcSet).toContain("/store/ilwir-home-kit/signal-jersey-960.webp 960w");
    expect(srcSet).toContain("/store/ilwir-home-kit/signal-jersey.webp 1254w");
  });

  it("emits srcset and sizes through imgProps for a ladder image", () => {
    const props = imgProps(JERSEY, {
      width: 640,
      height: 800,
      sizes: "(max-width: 640px) 50vw, 320px",
    });
    expect(props.src).toBe("/store/ilwir-home-kit/signal-jersey.webp");
    expect(props.srcSet).toContain("signal-jersey-640.webp 640w");
    expect(props.sizes).toBe("(max-width: 640px) 50vw, 320px");
  });

  it("leaves storage objects and other images without a srcSet", () => {
    const props = imgProps(SB, { width: 640, sizes: "50vw" });
    expect(props.src).toBe(SB);
    expect(props.srcSet).toBeUndefined();
    expect(props.sizes).toBe("50vw");
  });
});
