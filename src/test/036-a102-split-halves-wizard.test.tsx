import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { SplitHalvesHostSetup } from "@/components/sessions/SplitHalvesHostSetup";
import { initialSplitHalvesDraft } from "@/lib/sessions/split-halves";

describe("Spec 036 A102 — football/futsal host creation controls (release gated)", () => {
  const render = (sportName: string | null, enabled: boolean) =>
    renderToStaticMarkup(createElement(SplitHalvesHostSetup, {
      sportName, value: enabled ? initialSplitHalvesDraft(3) : null, onChange: () => {},
    }));
  it("only offers the optional controls to Football and Futsal", () => {
    for (const sport of ["Football", "Futsal"]) {
      expect(render(sport, false)).toContain("Enable Split-Halves mode");
      expect(render(sport, false)).toContain('aria-checked="false"');
    }
    for (const sport of ["Basketball", "Cricket", "Badminton", null]) {
      expect(render(sport, false)).toBe("");
      expect(render(sport, true)).toBe("");
    }
  });
  it("renders the host's 2..4 count stepper, descriptive minutes and tier fees", () => {
    const html = render("Futsal", true);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("Number of playing segments");
    expect(html).toContain("Add one playing segment");
    expect(html).toContain("Remove one playing segment");
    expect(html).toContain("Minutes per segment (optional information only)");
    expect(html).toContain("Offer 1 half");
    expect(html).toContain("Full match is required");
    expect(html).toContain("Price for full match, MYR");
  });
  it("does not mount an incomplete paid mode in the live wizard", () => {
    const source = readFileSync("src/routes/sessions.new.tsx", "utf8");
    const backend = readFileSync("src/lib/sessions.functions.ts", "utf8");
    expect(source).toContain("SPLIT_HALVES_RELEASE_ENABLED && isFootballish");
    expect(source).toContain("split_halves: null as SplitHalvesConfig | null");
    expect(backend).toContain("SPLIT_HALVES_NOT_RELEASED");
    expect(backend).toContain("if (data.split_halves != null && data.split_halves !== false)");
    expect(source).not.toContain("split_halves: form.split_halves");
  });
});
