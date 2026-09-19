import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";

// Ad-density/spacing guards only apply while ads are switched ON. Production
// default is ADS_ENABLED=false; this suite explicitly enables the flag so the
// 20px-spacing and 375px-density rules remain under test for Phase 2.
vi.mock("@/lib/ads-config", () => ({
  adsEnabled: () => true,
  adsensePublisherId: () => "ca-pub-8601180242474373",
}));

import { AdSlot } from "@/components/ads/AdSlot";

describe("T016 / FR-016: Ad density and safe interactive control spacing", () => {
  afterEach(() => cleanup());

  it("enforces safe vertical distance (>=20px) to prevent accidental clicks", () => {
    const { container } = render(
      React.createElement(AdSlot, { slotId: "9876543210" })
    );

    const wrapper = container.querySelector("[data-adslot-state]") as HTMLElement;
    expect(wrapper).not.toBeNull();

    // Padding top & bottom must be >= 20px to prevent accidental taps on neighboring controls
    const paddingTop = parseInt(wrapper.style.paddingTop, 10);
    const paddingBottom = parseInt(wrapper.style.paddingBottom, 10);

    expect(paddingTop).toBeGreaterThanOrEqual(20);
    expect(paddingBottom).toBeGreaterThanOrEqual(20);
  });

  it("constrains ad dimensions for 375px mobile viewports to comply with Google ad density ceiling", () => {
    const { container } = render(
      React.createElement(AdSlot, { slotId: "9876543210" })
    );

    const card = container.querySelector("[data-adslot-state] > div") as HTMLElement;
    expect(card).not.toBeNull();

    // Box sizing border-box, bounded width, and centered
    expect(card.style.boxSizing).toBe("border-box");
    expect(card.style.maxWidth).toBe("480px");
    expect(parseInt(card.style.minHeight, 10)).toBeLessThanOrEqual(120);
  });

  it("control verification: failing check if spacing was flush (< 16px)", () => {
    // A mock rogue ad wrapper with zero spacing flush against a button
    const rogueWrapper = document.createElement("div");
    rogueWrapper.style.paddingTop = "0px";
    rogueWrapper.style.paddingBottom = "0px";

    const isSafeSpacing = (el: HTMLElement) => {
      const pt = parseInt(el.style.paddingTop || "0", 10);
      const pb = parseInt(el.style.paddingBottom || "0", 10);
      return pt >= 16 && pb >= 16;
    };

    expect(isSafeSpacing(rogueWrapper)).toBe(false); // Rogue fails the safety gate
  });
});
