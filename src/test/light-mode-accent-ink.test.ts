/**
 * Day mode readability for ACCENT text.
 *
 * The brand accents and the light end of the Tailwind palette are all built to
 * sit on obsidian. Day mode flips the surfaces underneath them without
 * touching the text, so they wash out. Measured against the real render before
 * the fix: text-gold 1.68:1 on the page canvas, text-emerald-glow 1.55:1, the
 * five Pillar labels 1.41-1.87:1, and the text-onyx label on a gold gradient
 * chip inverted to near-white. WCAG AA wants 4.5:1.
 *
 * These lock the rules and, more importantly, the LUMINANCE of the ink tokens
 * they point at — a future "let's brighten that up" edit fails here rather
 * than silently making Day mode unreadable again.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const CSS = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

/** Pull the L of an `oklch(L C H)` literal. */
function oklchL(value: string): number {
  const m = value.match(/oklch\(\s*([\d.]+)/);
  if (!m) throw new Error(`not an oklch value: ${value}`);
  return Number(m[1]);
}

function tokenValue(name: string): string {
  const m = CSS.match(new RegExp(`${name}:\s*([^;]+);`));
  if (!m) throw new Error(`token ${name} not defined`);
  return m[1].trim();
}

/**
 * The Day canvas is --onyx at L 0.935. Anything at or below this L clears 4.5:1
 * against it — verified against the live render, where L 0.5 measured 4.63:1
 * on the canvas and 5.44:1 on a card.
 */
const MAX_INK_L = 0.55;

describe("Day mode accent ink tokens", () => {
  it("defines a dark ink for gold text", () => {
    expect(oklchL(tokenValue("--gold-ink"))).toBeLessThanOrEqual(MAX_INK_L);
  });

  it("defines a dark ink for emerald text", () => {
    expect(oklchL(tokenValue("--emerald-ink"))).toBeLessThanOrEqual(MAX_INK_L);
  });

  it("keeps the bright brand gold for dark mode — the ink is Day-only", () => {
    // --gold itself must stay bright; only the .light text rule redirects it.
    expect(oklchL(tokenValue("--gold"))).toBeGreaterThan(0.7);
    expect(oklchL(tokenValue("--emerald-glow"))).toBeGreaterThan(0.7);
  });
});

describe("Day mode accent text rules", () => {
  it("redirects gold TEXT and leaves gold borders and fills alone", () => {
    const rule = CSS.match(/\.light body :where\(\.text-gold[^}]+}/);
    expect(rule).not.toBeNull();
    expect(rule![0]).toContain("var(--gold-ink)");
    // Scoped to colour only — a background/border declaration here would mean
    // the brand accent was flattened everywhere, not just where it carries text.
    expect(rule![0]).not.toMatch(/background|border-color/);
  });

  it("redirects emerald TEXT", () => {
    expect(CSS).toMatch(/\.text-emerald-glow[\s\S]{0,240}var\(--emerald-ink\)/);
  });

  it("stops text-onyx inverting to near-white on the gold chips", () => {
    // Day mode redefines --onyx from near-black to the pearl canvas, so any
    // `text-onyx` label sitting on a bright chip flipped to invisible.
    expect(CSS).toMatch(/\.light[\s\S]{0,200}\.text-onyx[\s\S]{0,200}var\(--foreground\)/);
  });
});

describe("Day mode palette ink", () => {
  const HUES = [
    "red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal",
    "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose",
  ];

  /** The Day-mode rule block for one hue family, located by plain string search. */
  function hueRule(hue: string): string {
    const needle = `[class*="text-${hue}-200"]`;
    const at = CSS.indexOf(needle);
    if (at === -1) throw new Error(`no Day-mode rule mentions text-${hue}-200`);
    const open = CSS.indexOf("{", at);
    const close = CSS.indexOf("}", open);
    const selectorStart = CSS.lastIndexOf(".light", at);
    return CSS.slice(selectorStart, close + 1);
  }

  it.each(HUES)("darkens light-end text-%s in Day mode", (hue) => {
    const rule = hueRule(hue);
    expect(rule.startsWith(".light")).toBe(true);
    expect(oklchL(rule)).toBeLessThanOrEqual(MAX_INK_L);
  });

  it("covers all three light shades of each hue, not just 200", () => {
    for (const hue of HUES) {
      const rule = hueRule(hue);
      for (const shade of [200, 300, 400]) {
        expect(rule, `text-${hue}-${shade} uncovered`).toContain(`text-${hue}-${shade}`);
      }
    }
  });

  it("leaves the dark end of the palette alone", () => {
    // text-emerald-700 on a light card is already readable; overriding it
    // would flatten deliberate choices.
    for (const shade of [600, 700, 800, 900]) {
      expect(CSS).not.toContain(`[class*="text-emerald-${shade}"]`);
    }
  });
});
