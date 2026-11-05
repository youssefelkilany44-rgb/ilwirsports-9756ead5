// @vitest-environment happy-dom
/**
 * 030 T030 — luxury Qibla compass: 3D dial, honest modes, haptics, a11y.
 *
 * The component is presentational, so this test owns the contract:
 *  - the 24/7 automatic bearing renders without any sensor,
 *  - `Approximate` appears only when precision cannot be justified,
 *  - reduced motion is respected,
 *  - the bearing is in an aria-live region and the CTA is >= 44px,
 *  - haptics fire exactly once on lock and NEVER through navigator.vibrate
 *    directly (the shared helper owns the setting + cooldown).
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const h = vi.hoisted(() => ({
  haptic: vi.fn(),
  milestoneHaptic: vi.fn(),
  enabled: true,
}));

vi.mock("@/lib/haptics", () => ({
  haptic: (...args: unknown[]) => h.haptic(...args),
  milestoneHaptic: (...args: unknown[]) => h.milestoneHaptic(...args),
  isHapticEnabled: () => h.enabled,
  setHapticEnabled: vi.fn(),
  setHapticCooldown: vi.fn(),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({
      children,
      animate: _animate,
      transition: _transition,
      initial: _initial,
      ...rest
    }: React.HTMLAttributes<HTMLDivElement> & Record<string, unknown>) => (
      <div {...rest}>{children as React.ReactNode}</div>
    ),
  },
}));

import { LuxuryQiblaCompass } from "@/components/sessions/LuxuryQiblaCompass";

const base = {
  bearingDeg: 293,
  cardinal: "north-west",
  headingDeg: null,
  mode: "auto" as const,
  approximate: false,
  origin: "gps" as const,
  accuracyM: 8,
  onEnableLive: vi.fn(),
  onUseMyLocation: vi.fn(),
  compassEnabled: false,
};

describe("030 T030 — luxury Qibla compass", () => {
  beforeEach(() => {
    h.haptic.mockReset();
    h.milestoneHaptic.mockReset();
    h.enabled = true;
    Object.defineProperty(navigator, "vibrate", {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders the 3D stage, guidance, true-vs-magnetic note and an aria-live bearing", () => {
    render(<LuxuryQiblaCompass {...base} />);
    expect(screen.getByTestId("lqc-stage")).toBeInTheDocument();
    expect(screen.getByTestId("lqc-ring")).toBeInTheDocument();
    expect(screen.getByTestId("lqc-guidance").textContent).toMatch(/true north/i);
    expect(screen.getByText(/live dial follows magnetic north/i)).toBeInTheDocument();
    const live = screen.getByTestId("lqc-bearing-live");
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toContain("293");
    expect(live.textContent).toMatch(/current location/i);
    expect(screen.getByTestId("lqc-dial").getAttribute("aria-label")).toContain("293");
  });

  it("shows Approximate only when the reading cannot be presented as exact", () => {
    const { rerender } = render(<LuxuryQiblaCompass {...base} />);
    expect(screen.queryByTestId("lqc-approximate")).not.toBeInTheDocument();
    rerender(<LuxuryQiblaCompass {...base} approximate accuracyM={120} />);
    expect(screen.getByTestId("lqc-approximate")).toBeInTheDocument();
  });

  it("fires exactly one haptic when the bearing locks, and none for a venue-only bearing", () => {
    const { rerender } = render(<LuxuryQiblaCompass {...base} origin="venue" />);
    expect(h.haptic).not.toHaveBeenCalled();
    rerender(<LuxuryQiblaCompass {...base} origin="gps" />);
    expect(h.haptic).toHaveBeenCalledTimes(1);
    // Heading churn must not re-fire the lock haptic.
    rerender(<LuxuryQiblaCompass {...base} origin="gps" headingDeg={91} mode="live" />);
    expect(h.haptic).toHaveBeenCalledTimes(1);
    // Direct vibration is forbidden: the shared helper owns the setting.
    expect((navigator.vibrate as unknown as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it("honours prefers-reduced-motion", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query.includes("prefers-reduced-motion"),
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    render(<LuxuryQiblaCompass {...base} />);
    const root = screen.getByTestId("lqc-root");
    expect(root.getAttribute("data-reduced-motion")).toBe("true");
    expect(root.className).toContain("lqc--reduced");
  });

  it("keeps a >=44px single CTA and reports the live state honestly", () => {
    const onUseMyLocation = vi.fn();
    render(
      <LuxuryQiblaCompass {...base} mode="live" headingDeg={88} onUseMyLocation={onUseMyLocation} />,
    );
    const cta = screen.getByTestId("lqc-cta");
    expect(cta.getAttribute("data-min-tap")).toBe("44");
    expect(cta.style.minHeight).toBe("44px");
    expect(cta.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("lqc-dial").getAttribute("aria-label")).toMatch(/phone heading/i);
    expect(cta.textContent).toBe("Update my location");
    fireEvent.click(cta);
    expect(onUseMyLocation).toHaveBeenCalledTimes(1);
    expect(h.milestoneHaptic).toHaveBeenCalledTimes(1);
  });
});
