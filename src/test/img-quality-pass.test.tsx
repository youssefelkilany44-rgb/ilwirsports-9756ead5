/**
 * Store image quality pass (2026-12-05, owner-reported pixelation on the
 * 25-duas PDP). Locks four fixes:
 *
 *  1. Content-version marker on render-endpoint URLs — product images were
 *     re-uploaded to the SAME storage path when upgraded to HD, and edge /
 *     browser caches kept serving the old low-res renditions keyed by exact
 *     URL (observed live: 640x800 for a width=750 request). `v` mints fresh
 *     cache keys.
 *  2. PDP hero srcset tops out at 1440w so DPR-3 phones stay crisp.
 *  3. The 64px PDP thumbnail rail serves a 256w rendition instead of the
 *     full original (was ~1MB of thumbs on the duas PDP).
 *  4. Cart/checkout thumbs and reward-email photos are right-sized instead
 *     of shipping full originals / 2.5MB PNGs.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  SUPABASE_IMG_CONTENT_VERSION,
  emailOptimizedImageUrl,
  transformSupabaseImage,
} from "@/lib/img";
import { ProductGallery } from "@/components/store/ProductGallery";
import { LuxuryMediaThumb } from "@/components/store/LuxuryMediaThumb";

const SB =
  "https://x.supabase.co/storage/v1/object/public/store-assets/products/a-duas-promo.webp";

describe("content-version cache bust", () => {
  it("appends the version marker to render URLs", () => {
    const out = transformSupabaseImage(SB, { width: 750, quality: 75, resize: "contain" });
    expect(out).toContain(`v=${SUPABASE_IMG_CONTENT_VERSION}`);
    expect(out).toContain("/storage/v1/render/image/public/");
    expect(out).toContain("width=750");
  });

});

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
  it("renders a 160w rendition for Supabase-hosted media", () => {
    const { container } = render(<LuxuryMediaThumb src={SB} alt="Duas" />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toContain("width=160");
    expect(img.getAttribute("src")).toContain("/storage/v1/render/image/public/");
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
  it("right-sizes Supabase art for mail clients", () => {
    const out = emailOptimizedImageUrl(SB);
    expect(out).toContain("/storage/v1/render/image/public/");
    expect(out).toContain("width=1000");
    expect(out).toContain("quality=80");
    expect(out).toContain("resize=contain");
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
