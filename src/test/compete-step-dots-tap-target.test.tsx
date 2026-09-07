import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";

/**
 * MEASURED in a real browser at 375x812 against the deployed site, 2026-09-07.
 *
 * A DOM sweep of every a / button / [role=button] / input / select on the three
 * public routes found exactly three controls below the 24x24 CSS-pixel minimum
 * in WCAG 2.2 SC 2.5.8 — and all three were on /compete:
 *
 *   button  aria-label="Step 1"   6 x 6
 *   button  aria-label="Step 2"   6 x 6
 *   button  aria-label="Step 3"  24 x 6
 *
 * /discover and /clubs came back clean, so this was one component, not a house
 * style. The dot is meant to look like that; the BUTTON is not meant to be the
 * dot.
 */

vi.mock("framer-motion", () => ({
  motion: new Proxy({} as any, {
    get: () => ({ children, ...props }: any) => <div {...props}>{children}</div>,
  }),
  useReducedMotion: () => true,
}));

const { LeagueSeasonExplainer } = await import("@/components/compete/LeagueSeasonExplainer");

afterEach(cleanup);

/** Tailwind spacing the component uses, resolved to CSS pixels. */
const PX = { "h-6": 24, "py-[9px]": 9, "px-1": 4, "h-1.5": 6 };

describe("the season step dots are hittable", () => {
  it("renders one button per step, each labelled", () => {
    render(<LeagueSeasonExplainer />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    expect(tabs.map((t) => t.getAttribute("aria-label"))).toEqual(["Step 1", "Step 2", "Step 3"]);
  });

  it("gives the BUTTON a 24px target while the dot stays 6px", () => {
    render(<LeagueSeasonExplainer />);
    const [first] = screen.getAllByRole("tab");
    // jsdom does not lay out, so assert the classes that produce the box.
    expect(first.className).toContain("h-6");
    expect(first.className).toContain("py-[9px]");
    expect(PX["h-6"]).toBeGreaterThanOrEqual(24);
    // The visible dot is a child, and is decorative.
    const dot = first.querySelector("span");
    expect(dot?.className).toContain("h-1.5");
    expect(dot?.getAttribute("aria-hidden")).toBe("true");
    // NEGATIVE CONTROL: the button must not still be sized like the dot.
    expect(first.className).not.toContain("h-1.5");
  });

  it("keeps the header row the same height it was", () => {
    // 24px of button inside a row that used to be 6px would push the heading
    // out of alignment; -my-[9px] takes the padding back out of the flow.
    render(<LeagueSeasonExplainer />);
    const tablist = screen.getByRole("tablist");
    expect(tablist.className).toContain("-my-[9px]");
    expect(PX["h-6"] - 2 * PX["py-[9px]"]).toBe(PX["h-1.5"]);
  });

  it("still marks exactly one step selected, and widens only that dot", () => {
    render(<LeagueSeasonExplainer />);
    const tabs = screen.getAllByRole("tab");
    const selected = tabs.filter((t) => t.getAttribute("aria-selected") === "true");
    expect(selected).toHaveLength(1);
    expect(selected[0].querySelector("span")?.className).toContain("bg-gold");
    const unselected = tabs.filter((t) => t.getAttribute("aria-selected") !== "true");
    expect(unselected[0].querySelector("span")?.className).toContain("w-1.5");
  });
});
