/**
 * ADS_ENABLED=false invariant (owner decision 2026-09-19).
 *
 * Ads are not allowed to degrade the main app or Store. While the flag is off
 * the app must: load no AdSense ad script, render no ad slot, render no ad
 * consent banner, and make no advertising storage calls. This suite pins that
 * invariant so a future "just re-enable it" change has to delete a test that
 * names the owner decision.
 *
 * The flag is mocked explicitly per case (vi.mock is hoisted, so we use a
 * module-level knob the factory reads).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";

let mockAdsEnabled = false;

vi.mock("@/lib/ads-config", () => ({
  adsEnabled: () => mockAdsEnabled,
  adsensePublisherId: () => "ca-pub-8601180242474373",
}));

// Consent banner imports the loader for setAdsConsent; stub it so no
// localStorage / Consent Mode path runs.
vi.mock("@/components/ads/AdSenseLoader", () => ({
  getAdsConsent: () => "denied",
  setAdsConsent: () => void 0,
  removeAdSenseScript: () => void 0,
}));

import { ConsentBanner } from "@/components/ads/ConsentBanner";
import { AdSlot } from "@/components/ads/AdSlot";

describe("ADS_ENABLED=false — ads fully suppressed", () => {
  beforeEach(() => {
    mockAdsEnabled = false;
    // Simulate a first-run browser (no stored consent choice) so the banner
    // would otherwise show on a content route.
    try {
      window.localStorage.clear();
    } catch {
      /* storage may be blocked */
    }
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, pathname: "/sports/football" },
    });
  });

  afterEach(() => cleanup());

  it("renders no ad consent banner while ads are disabled", () => {
    const { container } = render(React.createElement(ConsentBanner));
    // The banner carries role="dialog" + "Advertising consent" label when shown.
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).not.toContain("Allow all");
    expect(container.textContent).not.toContain("Essential only");
  });

  it("renders no ad slot while ads are disabled, even with a real slot id", () => {
    const { container } = render(React.createElement(AdSlot, { slotId: "9876543210" }));
    expect(container.innerHTML).toBe("");
    expect(container.querySelector("ins.adsbygoogle")).toBeNull();
    expect(container.querySelector("[data-adslot-state]")).toBeNull();
  });

  it("writes no advertising storage while ads are disabled", () => {
    render(React.createElement(ConsentBanner));
    render(React.createElement(AdSlot, { slotId: "9876543210" }));
    // No ads_consent or ads_consent_seen key is created by the suppressed path.
    let keys: string[] = [];
    try {
      keys = Object.keys(window.localStorage);
    } catch {
      /* storage blocked — trivially no writes */
    }
    const adsKeys = keys.filter((k) => k.includes("ads"));
    expect(adsKeys).toEqual([]);
  });
});

describe("ADS_ENABLED=true — consent banner surface returns (Phase 2 parity)", () => {
  beforeEach(() => {
    mockAdsEnabled = true;
    try {
      window.localStorage.clear();
    } catch {
      /* storage may be blocked */
    }
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, pathname: "/sports/football" },
    });
  });

  afterEach(() => cleanup());

  it("shows the consent banner on a content route when ads are enabled", () => {
    const { container } = render(React.createElement(ConsentBanner));
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(container.textContent).toContain("Allow all");
  });
});
