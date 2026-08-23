import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";

// Consent helper is imported by AdSlot; keep it inert so the component's
// no-slot branch is exercised in isolation.
vi.mock("@/components/ads/AdSenseLoader", () => ({
  getAdsConsent: () => "denied",
}));

import { AdSlot } from "@/components/ads/AdSlot";

afterEach(() => cleanup());

describe("AdSlot — pre-approval renders nothing", () => {
  it("renders null (no placeholder ad container) when no real slot is configured", () => {
    const { container } = render(<AdSlot />);
    // Nothing at all in the DOM — no branded card, no reserved ad box.
    expect(container.innerHTML).toBe("");
    expect(container.querySelector("[data-adslot-state]")).toBeNull();
  });

  it("renders null for the placeholder sentinel slot id too", () => {
    const { container } = render(<AdSlot slotId="REPLACE_WITH_REAL_SLOT_ID" />);
    expect(container.innerHTML).toBe("");
  });
});
