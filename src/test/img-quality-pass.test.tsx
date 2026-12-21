/**
 * Image serving rules (2026-12-21). Supersedes the 2026-12-05 rendition pass:
 * storage image transformations are not enabled on this project, so every
 * render-endpoint URL answered 403 and the surfaces that used them rendered
 * empty (product gallery, store cards, cart thumbs, email art). Nothing here
 * builds a render URL any more; everything serves the stored object.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { emailOptimizedImageUrl } from "@/lib/img";
import { ProductGallery } from "@/components/store/ProductGallery";
import { LuxuryMediaThumb } from "@/components/store/LuxuryMediaThumb";

const SB =
  "https://x.supabase.co/storage/v1/object/public/store-assets/products/a-duas-promo.webp";

describe("PDP gallery media source", () => {
  // 2026-12-21: these used to assert that the gallery built render-endpoint
  // URLs. Image transformations are not enabled on this project, so those
  // URLs 403'd and the PDP rendered empty images - the assertion was locking
  // in the defect. The gallery now serves the stored object URL.
  it("serves the stored object URL and never a render URL", () => {
    const { container } = render(
      <ProductGallery
        images={[{ url: SB, alt: "Duas" }]}
        title="Duas"
        webpSiblingOf={() => null}
        activeExternalUrl={null}
        onSelectImage={() => {}}
        heroEager
      />,
    );
    const imgs = [...container.querySelectorAll("img")];
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) {
      expect(img.getAttribute("src")).toBe(SB);
      expect(img.getAttribute("srcset") ?? "").not.toContain("/render/image/");
    }
  });
});

describe("cart/checkout thumb right-sizing", () => {
  it("serves the stored object for Supabase-hosted media", () => {
    const { container } = render(<LuxuryMediaThumb src={SB} alt="Duas" />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(SB);
    expect(img.getAttribute("src")).not.toContain("/render/image/");
  });

  it("prefers the .webp sibling for bundled /store PNGs", () => {
    const { container } = render(
      <LuxuryMediaThumb src="/store/ilwir-home-kit/signal-jersey.png" alt="Jersey" />,
    );
    expect(container.querySelector("img")!.getAttribute("src")).toBe(
      "/store/ilwir-home-kit/signal-jersey.webp",
    );
  });

  it("passes signed / non-public URLs through untouched", () => {
    const signed = "https://x.supabase.co/storage/v1/object/sign/gallery-media/t/1.jpg?token=abc";
    const { container } = render(<LuxuryMediaThumb src={signed} alt="Personalised" />);
    expect(container.querySelector("img")!.getAttribute("src")).toBe(signed);
  });
});

describe("reward email image URLs", () => {
  it("serves the stored object to mail clients", () => {
    const out = emailOptimizedImageUrl(SB);
    expect(out).toBe(SB);
    expect(out).not.toContain("/render/image/");
  });

  it("swaps heavy local /store PNGs for their .webp sibling", () => {
    expect(emailOptimizedImageUrl("https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.png")).toBe(
      "https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.webp",
    );
  });

  it("leaves other hosts untouched", () => {
    expect(emailOptimizedImageUrl("https://cdn.example.com/a.jpg")).toBe(
      "https://cdn.example.com/a.jpg",
    );
  });
});
