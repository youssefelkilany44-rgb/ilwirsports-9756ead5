import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = {
  detail: readFileSync(join(process.cwd(), "src/components/store/ProductDetail.tsx"), "utf8"),
  gallery: readFileSync(join(process.cwd(), "src/components/store/ProductGallery.tsx"), "utf8"),
  video: readFileSync(join(process.cwd(), "src/components/store/ProductVideo.tsx"), "utf8"),
  checkout: readFileSync(join(process.cwd(), "src/components/store/Checkout.tsx"), "utf8"),
  input: readFileSync(join(process.cwd(), "src/components/ui/input.tsx"), "utf8"),
  guest: readFileSync(join(process.cwd(), "src/routes/checkout.guest.tsx"), "utf8"),
  nudge: readFileSync(join(process.cwd(), "src/components/store/ActiveOrderNudge.tsx"), "utf8"),
  promo: readFileSync(join(process.cwd(), "src/components/store/PromoBanner.tsx"), "utf8"),
};

describe("consumer-critical touch targets", () => {
  it("PDP quantity and viewer controls are at least 44px", () => {
    expect(files.detail).toContain("grid h-11 w-11");
    expect(files.detail).not.toContain("grid h-11 w-9");
    expect(files.gallery).toContain("h-11 w-11");
  });

  it("video play and mute controls are at least 44px", () => {
    expect(files.video).toContain("h-11 w-11");
    expect(files.video).toContain("min-h-11");
  });

  it("checkout fields and recovery actions keep mobile target size", () => {
    expect(files.input).toMatch(/h-11[\s\S]{0,500}md:h-9/);
    expect(files.checkout).toMatch(/h-11[\s\S]{0,240}md:h-9/);
    expect(files.checkout).toContain("min-h-11");
    expect(files.guest).toContain("h-11 w-11");
  });

  it("store order and promo actions use 44px hit areas", () => {
    expect(files.nudge).toContain("min-h-11");
    expect(files.promo).toContain("min-h-11");
  });
});
