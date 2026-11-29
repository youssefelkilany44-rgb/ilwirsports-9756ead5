// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, fireEvent, cleanup } from "@testing-library/react";
import { useApp } from "@/lib/store";
import {
  useThemePrefsStore,
  applyClarityMode,
  getThemeDocumentAttributes,
} from "@/lib/theme-prefs";
import { getRootDocumentAttributesFromCookieHeader } from "@/lib/root-document-attrs";
import { BarakahBackdrop } from "@/components/barakah/BarakahBackdrop";
import { ThemeSettings } from "@/components/settings/ThemeSettings";

const ROOT = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("R146 Luxury Barakah Liquid Gold, Dark-Mode Clarity & Residual Day Slabs", () => {
  beforeEach(() => {
    cleanup();
    useApp.setState({ barakah: false, barakahOrigin: null });
    useThemePrefsStore.setState({ mode: "night", clarity: "standard" });
    document.documentElement.classList.remove("light");
    document.documentElement.removeAttribute("data-clarity");
  });

  it("defines Obsidian-Bronze Night Barakah, Champagne Gold Day Barakah, lifted Dark tokens & Day vignette suppression", () => {
    const css = read("src/styles.css");
    // Dark baseline clarity lift
    expect(css).toContain("--obsidian: oklch(0.205 0.004 160);");
    expect(css).toContain("--mist: oklch(0.81 0.006 90);");
    expect(css).toContain("--border: oklch(1 0 0 / 21%);");
    // Night Barakah Obsidian-Bronze (no pitch-black emerald)
    expect(css).not.toContain("--background: oklch(0.13 0.015 160);");
    expect(css).toContain("--onyx: oklch(0.145 0.022 76);");
    // Day Barakah Champagne Gold Alabaster
    expect(css).toContain("html.light .barakah");
    expect(css).toContain("--onyx: oklch(0.955 0.018 84);");
    // Day vignette hidden
    expect(css).toContain("html.light .pillars-vignette-dark");
  });

  it("captures button origin in useApp without persisting barakahOrigin and renders Day Champagne vs Night Burnished Gold backdrop", () => {
    useApp.getState().toggleBarakah({ x: 310, y: 28 });
    expect(useApp.getState().barakah).toBe(true);
    expect(useApp.getState().barakahOrigin).toEqual({ x: 310, y: 28, seq: 1 });

    // Night mode -> burnished-gold anchored at button origin
    const { getByTestId, rerender } = render(<BarakahBackdrop />);
    const backdrop = getByTestId("barakah-backdrop");
    expect(backdrop.getAttribute("data-barakah-tone")).toBe("burnished-gold");
    expect(backdrop.style.transformOrigin).toBe("310px 28px");

    // Day mode -> champagne-gold
    useThemePrefsStore.setState({ mode: "day" });
    rerender(<BarakahBackdrop />);
    expect(getByTestId("barakah-backdrop").getAttribute("data-barakah-tone")).toBe(
      "champagne-gold",
    );
  });

  it("toggles High Clarity in ThemeSettings, persists cookie, and hydrates SSR document attributes cleanly", () => {
    const { getByRole } = render(<ThemeSettings />);
    const toggle = getByRole("switch", { name: /Toggle High Clarity mode/i });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(document.documentElement.getAttribute("data-clarity")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(document.documentElement.getAttribute("data-clarity")).toBe("high");
    expect(document.cookie).toContain("ilwir_clarity=high");

    // SSR cookie round-trip
    const ssrHigh = getRootDocumentAttributesFromCookieHeader(
      "ilwir_theme=day; ilwir_clarity=high",
    );
    expect(ssrHigh.className).toBe("light");
    expect(ssrHigh["data-clarity"]).toBe("high");

    // Default SSR omits data-clarity
    const ssrDefault = getRootDocumentAttributesFromCookieHeader("ilwir_theme=night");
    expect(ssrDefault["data-clarity"]).toBeUndefined();
    expect(getThemeDocumentAttributes("night")).not.toHaveProperty("data-clarity");

    applyClarityMode("standard");
    expect(document.documentElement.getAttribute("data-clarity")).toBeNull();
  });

  it("removes hardcoded dark slabs in ReputationRadarHero & LiveNearYou and wires 1150ms wave in TopBar", () => {
    const radar = read("src/components/profile/ReputationRadarHero.tsx");
    expect(radar).toContain('background: "var(--surface-hero-radar)"');
    expect(radar).not.toContain("oklch(0.13 0.02 160");

    const live = read("src/components/LiveNearYou.tsx");
    expect(live).toContain('background: "var(--surface-card-emerald)"');
    expect(live).not.toContain("bg-[#0b1713]");
    expect(live).not.toContain("bg-[#092b21]");

    const topBar = read("src/components/layout/TopBar.tsx");
    expect(topBar).toContain("runCircularWaveTransition");
    expect(topBar).toContain("duration: 1150");
  });
});
