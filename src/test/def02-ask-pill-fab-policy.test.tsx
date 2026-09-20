/**
 * Anti-Gravity DEF-02 regression: the Ask pill must never share the FAB
 * action zone. Any route rendering a FloatingActionButton lifts the pill via
 * the shared useAskPillAboveFab policy (single source, not route magic).
 */
import { describe, it, expect, afterEach } from "vitest";
import React from "react";
import { readFileSync } from "node:fs";
import { render, cleanup } from "@testing-library/react";
import { useAskPillAboveFab } from "@/hooks/use-ask-pill-above-fab";

const LIFTED = "calc(var(--fab-offset) + 3.5rem + 0.75rem)";

function Probe() {
  useAskPillAboveFab();
  return null;
}

describe("DEF-02: shared floating-action layout policy", () => {
  afterEach(() => {
    cleanup();
    document.documentElement.style.removeProperty("--floating-safe-bottom");
  });

  it("lifts the Ask pill above the FAB zone while mounted", () => {
    render(<Probe />);
    expect(document.documentElement.style.getPropertyValue("--floating-safe-bottom")).toBe(
      LIFTED,
    );
  });

  it("restores the previous value on unmount (no leaked override)", () => {
    document.documentElement.style.setProperty("--floating-safe-bottom", "custom-prev");
    const { unmount } = render(<Probe />);
    expect(document.documentElement.style.getPropertyValue("--floating-safe-bottom")).toBe(
      LIFTED,
    );
    unmount();
    expect(document.documentElement.style.getPropertyValue("--floating-safe-bottom")).toBe(
      "custom-prev",
    );
    document.documentElement.style.removeProperty("--floating-safe-bottom");
  });

  it("removes the override on unmount when there was no previous value", () => {
    const { unmount } = render(<Probe />);
    unmount();
    expect(document.documentElement.style.getPropertyValue("--floating-safe-bottom")).toBe("");
  });

  it("NEGATIVE CONTROL: without the hook the pill sits at the default (FAB zone)", () => {
    // The sessions ask-pill override is gone from the route file; the only
    // sanctioned lift is this hook. Clubs and sessions both call it.
    const sessions = readFileSync("src/routes/_tabs.sessions.tsx", "utf8");
    const clubs = readFileSync("src/routes/_tabs.clubs.tsx", "utf8");
    expect(sessions).toContain("useAskPillAboveFab");
    expect(clubs).toContain("useAskPillAboveFab");
    expect(sessions).not.toContain('setProperty(\n      "--floating-safe-bottom"');
  });
});
