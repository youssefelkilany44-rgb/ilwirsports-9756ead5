/**
 * Motion-policy tests for <GlobalProofTiles />.
 *
 * Covers:
 *   - Cascade is gated on viewport entry (scroll-trigger).
 *   - prefers-reduced-motion / manual override disables the cascade.
 *   - `motionMode` prop is reflected on the surface for downstream consumers.
 *   - One-shot analytics event fires on first cascade play (per session).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
}));

// Controllable useInView + useReducedMotion.
const inViewRef = { value: false };
const reducedRef = { value: false };

vi.mock("framer-motion", async () => {
  const actual = await vi.importActual<any>("framer-motion");
  return {
    ...actual,
    useInView: () => inViewRef.value,
    useReducedMotion: () => reducedRef.value,
  };
});

const trackOnceMock = vi.fn();
vi.mock("@/lib/analytics", () => ({
  trackOnce: (...args: any[]) => trackOnceMock(...args),
}));

import { GlobalProofTiles } from "@/components/home/GlobalProofTiles";

beforeEach(() => {
  inViewRef.value = false;
  reducedRef.value = false;
  trackOnceMock.mockReset();
});

describe("<GlobalProofTiles /> motion policy", () => {
  it("does not play the cascade until the section enters the viewport", () => {
    inViewRef.value = false;
    render(<GlobalProofTiles sessions={1} clubs={2} mvps={3} />);
    const section = screen.getByTestId("global-proof-tiles");
    expect(section.getAttribute("data-in-view")).toBe("false");
    expect(trackOnceMock).not.toHaveBeenCalled();
  });

  it("plays the cascade and fires analytics when in view (premium default)", () => {
    inViewRef.value = true;
    render(<GlobalProofTiles sessions={1} clubs={2} mvps={3} />);
    const section = screen.getByTestId("global-proof-tiles");
    expect(section.getAttribute("data-in-view")).toBe("true");
    expect(section.getAttribute("data-motion-mode")).toBe("premium");
    expect(trackOnceMock).toHaveBeenCalledTimes(1);
    expect(trackOnceMock).toHaveBeenCalledWith(
      "home_proof_tiles_cascade_play",
      "home_proof_tiles_cascade_play",
      { motion_mode: "premium" },
    );
  });

  it("reflects motionMode=subtle and reports it in the analytics payload", () => {
    inViewRef.value = true;
    render(<GlobalProofTiles sessions={1} clubs={2} mvps={3} motionMode="subtle" />);
    const section = screen.getByTestId("global-proof-tiles");
    expect(section.getAttribute("data-motion-mode")).toBe("subtle");
    expect(trackOnceMock).toHaveBeenCalledWith(
      "home_proof_tiles_cascade_play",
      "home_proof_tiles_cascade_play",
      { motion_mode: "subtle" },
    );
  });

  it("respects prefers-reduced-motion: no cascade analytics fires", () => {
    inViewRef.value = true;
    reducedRef.value = true;
    render(<GlobalProofTiles sessions={1} clubs={2} mvps={3} />);
    const section = screen.getByTestId("global-proof-tiles");
    expect(section.getAttribute("data-reduced-motion")).toBe("true");
    expect(trackOnceMock).not.toHaveBeenCalled();
  });
});
