/**
 * UX T082 (remainder) — the two accessibility defects that were still live in
 * this tree after `ac5222bd6`.
 *
 * Both were verified broken here by reading the files, not by trusting a row:
 *
 * 1. `VenueMapPicker` wrapped a `<button>` inside `li[role="option"]`. axe
 *    reports that as `nested-interactive`, and functionally it put a second tab
 *    stop inside a combobox whose keyboard model is "focus stays in the input,
 *    `aria-activedescendant` points at the option, Enter picks it".
 * 2. The mosque marker in `PremiumSessionMap` was a 28×28 divIcon with no
 *    accessible name. Phase D measured 4.2–12.8 px of safe space on it, which
 *    is both the D11-F4 target-size failure and an unnamed control.
 *
 * Method note, stated plainly: these are **structural pins**, not render tests.
 * Driving the Leaflet map under happy-dom needs the tile layer, the mosque
 * server function and the debounce all stubbed, and a stubbed map would prove
 * less about the real marker HTML than reading the builder does. The pins are
 * written with negative controls — the pre-fix shape is asserted absent — so a
 * regression has to actively reintroduce it rather than quietly drift.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

function readCode(rel: string): string {
  const src = readFileSync(path.resolve(process.cwd(), rel), "utf8");
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

describe("VenueMapPicker — an option is not a button inside a button", () => {
  const code = readCode("src/components/sessions/VenueMapPicker.tsx");

  /** The option element's own body: from `role="option"` to the closing tag. */
  function optionBody(): string {
    const at = code.indexOf('role="option"');
    expect(at, "the listbox must still render role=option").toBeGreaterThan(-1);
    const end = code.indexOf("</motion.li>", at);
    expect(end, "the option must still be a motion.li").toBeGreaterThan(at);
    return code.slice(at, end);
  }

  it("has no interactive child inside the option", () => {
    // The negative control: this is exactly the shape that was removed.
    expect(optionBody()).not.toContain("<button");
  });

  it("keeps activation on the option itself", () => {
    const body = optionBody();
    expect(body).toContain("onClick=");
    expect(body).toContain("aria-selected={active}");
  });

  it("keeps focus in the combobox when an option is picked", () => {
    // Without preventDefault on mousedown, clicking steals focus from the input
    // and aria-activedescendant stops meaning anything.
    expect(optionBody()).toContain("onMouseDown={(e) => e.preventDefault()}");
  });
});

describe("PremiumSessionMap — the mosque marker is a named 48px target", () => {
  const code = readCode("src/components/sessions/PremiumSessionMap.tsx");

  it("gives the marker a 48×48 hit area", () => {
    expect(code).toContain("width:48px;height:48px");
    // Negative control: 28px must no longer be the marker's own box.
    expect(code).not.toMatch(/width:28px;height:28px[^`]*role="img"/);
  });

  it("keeps the visible dot at its designed size inside the hit area", () => {
    // The hit area grew; the artwork must not have.
    expect(code).toContain("width:28px;height:28px;border-radius:50%");
  });

  it("names the marker, so it is not an unnamed control", () => {
    const at = code.indexOf("width:48px;height:48px");
    expect(at).toBeGreaterThan(-1);
    const body = code.slice(at, at + 700);
    expect(body).toContain('role="img"');
    expect(body).toContain("aria-label=");
  });

  it("escapes the interpolated mosque name", () => {
    // A mosque name is user-adjacent data going into an HTML string.
    const at = code.indexOf("width:48px;height:48px");
    const body = code.slice(at, at + 900);
    expect(body).toMatch(/escapeAttr\(/);
  });

  it("names the session pulse marker too", () => {
    const at = code.indexOf("function pulseIconHTML");
    expect(at).toBeGreaterThan(-1);
    const body = code.slice(at, at + 800);
    expect(body).toContain('role="img"');
    expect(body).toContain("aria-label=");
  });
});
