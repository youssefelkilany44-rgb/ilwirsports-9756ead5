/**
 * Spec 026 T023 — the filter chips sit on top of a map, so their contrast cannot
 * depend on whatever tile happens to be underneath. They use a solid dark
 * surface instead of translucent glass, and the active chip inverts to a solid
 * emerald fill.
 *
 * Measured against the palette in `src/styles.css`:
 *   pearl #F5F5F2 on onyx #0A0A0A = 18.13:1
 *   mist  #A3A3A3 on onyx #0A0A0A = 7.85:1
 *   onyx  #0A0A0A on emerald-glow #36D399 = 10.31:1
 *   pearl on emerald-glow = 1.76:1 — which is why the active chip never uses pearl text.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MapChip } from "@/components/map/MapChip";

afterEach(() => cleanup());

describe("026 T023 MapChip contrast", () => {
  it("inactive: solid dark surface, hairline border, pearl text — never translucent glass", () => {
    render(<MapChip label="Futsal" />);
    const chip = screen.getByRole("button", { name: "Futsal" });
    expect(chip.className).toContain("bg-onyx");
    expect(chip.className).toContain("text-pearl");
    expect(chip.className).toMatch(/\bborder\b/);
    expect(chip.className).toContain("border-white/15");
    expect(chip.className).not.toContain("surface-glass");
    expect(chip.className).not.toContain("text-mist");
  });

  it("active: solid emerald fill with onyx text, and no gradient", () => {
    render(<MapChip label="Futsal" active />);
    const chip = screen.getByRole("button", { name: "Futsal" });
    expect(chip.className).toContain("bg-emerald-glow");
    expect(chip.className).toContain("text-onyx");
    expect(chip.className).not.toContain("gradient");
    expect(chip.className).not.toContain("text-pearl");
    expect(chip).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps a 44px touch target and reports its pressed state", () => {
    const onClick = vi.fn();
    render(<MapChip label="Tonight" onClick={onClick} />);
    const chip = screen.getByRole("button", { name: "Tonight" });
    expect(chip.className).toContain("min-h-11");
    expect(chip).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("uses a separate accessible name when the visible label is an abbreviation", () => {
    render(<MapChip label="5v5" ariaLabel="Five a side" />);
    expect(screen.getByRole("button", { name: "Five a side" })).toBeInTheDocument();
  });
});
