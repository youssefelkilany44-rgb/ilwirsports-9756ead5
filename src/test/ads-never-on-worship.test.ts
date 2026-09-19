import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, act } from "@testing-library/react";
import React from "react";

let mockConsentState: "granted" | "denied" | "unspecified" = "denied";

vi.mock("@/components/ads/AdSenseLoader", () => ({
  getAdsConsent: () => mockConsentState,
}));

// These suites exercise ad-slot rendering behaviour, which only applies while
// ads are switched ON. Production default is ADS_ENABLED=false; here the flag
// is explicitly enabled so the worship-suppression and non-personalized guards
// remain under test instead of being short-circuited by the off switch.
vi.mock("@/lib/ads-config", () => ({
  adsEnabled: () => true,
  adsensePublisherId: () => "ca-pub-8601180242474373",
}));

import { AdSlot, isWorshipSurface } from "@/components/ads/AdSlot";

describe("T014 / FR-013 / SC-007: Ads never render on worship surfaces", () => {
  const originalPathname = window.location.pathname;

  beforeEach(() => {
    mockConsentState = "granted";
    (window as any).adsbygoogle = [];
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, pathname: originalPathname },
    });
  });

  const worshipRoutes = [
    "/deen",
    "/deen/",
    "/deen/qibla",
    "/prayer",
    "/prayer-times",
    "/blog/match-day-prayer-scheduling",
    "/quran/surah-al-baqarah",
    "/qibla-finder",
  ];

  it.each(worshipRoutes)(
    "strictly refuses to render an ad slot on worship route '%s'",
    (route) => {
      Object.defineProperty(window, "location", {
        writable: true,
        value: { ...window.location, pathname: route },
      });

      expect(isWorshipSurface(route)).toBe(true);

      const { container } = render(
        React.createElement(AdSlot, { slotId: "9876543210" })
      );

      // DOM must be completely empty: no ad markup, no ins element, no placeholder
      expect(container.innerHTML).toBe("");
      expect(container.querySelector("ins.adsbygoogle")).toBeNull();
      expect(container.querySelector("[data-adslot-state]")).toBeNull();
    }
  );

  it("negative control: renders ad unit on standard non-worship surface", () => {
    const publicRoute = "/sports/football";
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, pathname: publicRoute },
    });

    expect(isWorshipSurface(publicRoute)).toBe(false);

    const { container } = render(
      React.createElement(AdSlot, { slotId: "9876543210" })
    );

    // On standard route with real slot ID, ad unit MUST mount
    const ins = container.querySelector("ins.adsbygoogle");
    expect(ins).not.toBeNull();
    expect(ins?.getAttribute("data-ad-slot")).toBe("9876543210");
  });

  it("control verification: failing gate demonstration", () => {
    // Deliberately simulate an unshielded ad unit mounted on a worship surface
    // to prove the gate condition would catch and fail on any ad leakage.
    const fakeLeakageContainer = document.createElement("div");
    fakeLeakageContainer.innerHTML = '<div data-adslot-state="ready"><ins class="adsbygoogle" data-ad-slot="9876543210"></ins></div>';

    const hasAdLeakage = fakeLeakageContainer.querySelector("ins.adsbygoogle") !== null;
    expect(hasAdLeakage).toBe(true); // Gate proves leakage is detectable

    // Real AdSlot on /deen never produces this:
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, pathname: "/deen" },
    });
    const { container } = render(
      React.createElement(AdSlot, { slotId: "9876543210" })
    );
    expect(container.querySelector("ins.adsbygoogle")).toBeNull();
  });
});

describe("T012 / FR-011 / SC-006: Non-personalized ads on consent absence/refusal", () => {
  afterEach(() => cleanup());

  it("serves non-personalized ads without error when consent is denied", () => {
    mockConsentState = "denied";
    (window as any).adsbygoogle = [];

    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, pathname: "/sports/football" },
    });

    const { container } = render(
      React.createElement(AdSlot, { slotId: "9876543210" })
    );

    const root = container.querySelector("[data-adslot-state]");
    expect(root).not.toBeNull();
    expect(root?.getAttribute("data-adslot-state")).toBe("non-personalized");

    const ins = container.querySelector("ins.adsbygoogle");
    expect(ins).not.toBeNull();
    expect(ins?.getAttribute("data-ad-non-personalized-ads")).toBe("1");
    expect((window as any).adsbygoogle.requestNonPersonalizedAds).toBe(1);
  });
});

describe("T015 / FR-014 / SC-008: Space containment and clean collapse on unfilled", () => {
  afterEach(() => cleanup());

  it("contains layout styles to prevent CLS before ad fill", () => {
    mockConsentState = "granted";
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, pathname: "/sports/football" },
    });

    const { container } = render(
      React.createElement(AdSlot, { slotId: "9876543210" })
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.style.contain).toBe("layout");
  });

  it("collapses cleanly to null when Google marks slot as unfilled", async () => {
    mockConsentState = "granted";
    Object.defineProperty(window, "location", {
      writable: true,
      value: { ...window.location, pathname: "/sports/football" },
    });

    const { container } = render(
      React.createElement(AdSlot, { slotId: "9876543210" })
    );

    const ins = container.querySelector("ins.adsbygoogle");
    expect(ins).not.toBeNull();

    // Trigger Google AdSense unfilled attribute change
    await act(async () => {
      ins?.setAttribute("data-ad-status", "unfilled");
      // Wait a microtask for MutationObserver
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.innerHTML).toBe("");
  });
});
