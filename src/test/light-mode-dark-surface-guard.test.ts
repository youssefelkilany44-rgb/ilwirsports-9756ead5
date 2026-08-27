import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

/**
 * REGRESSION LOCK for "admin/app screens are unreadable in Day (light) mode".
 *
 * Day mode is implemented as a set of `.light body :where(...)` overrides that
 * neutralise hard-coded dark utility classes. That is a BLOCKLIST, so it fails
 * silently the moment someone uses a dark class nobody listed.
 *
 * That is exactly what happened: `text-zinc-*` / `text-slate-*` were flipped to
 * a dark foreground, but the matching dark BACKGROUNDS (`bg-zinc-800/80`,
 * `bg-slate-900/40`, …) were not, so those surfaces rendered dark text on a
 * dark box. Real casualties: the venue pill on the sessions tab and the
 * CANCELLED / ENDED / locked role="status" badges on the premium session card.
 *
 * The rule these tests encode: **if a family's dark TEXT is overridden in light
 * mode, that family's dark BACKGROUND must be overridden too.** Otherwise the
 * two overrides collide into invisible content.
 */
const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");

/** Only the `.light` override block matters here. */
const lightBlock = css.slice(css.indexOf(".light"));

describe("light mode — dark neutral surfaces must be neutralised", () => {
  const families = ["zinc", "slate", "neutral", "gray", "stone"];

  for (const fam of families) {
    it(`neutralises dark bg-${fam}-* backgrounds in Day mode`, () => {
      const hasDarkBg =
        lightBlock.includes(`bg-${fam}-8`) || lightBlock.includes(`bg-${fam}-9`);
      expect(hasDarkBg).toBe(true);
    });
  }

  it("does NOT blanket-override genuinely light neutrals (bg-*-100/200)", () => {
    // A selector matching `bg-zinc-1` would also swallow bg-zinc-100.
    expect(lightBlock).not.toMatch(/\[class\*="bg-(zinc|slate|neutral|gray|stone)-[12]"\]/);
  });

  it("neutralises the companion dark borders and rings", () => {
    expect(lightBlock).toMatch(/\[class\*="border-zinc-7"\]/);
    expect(lightBlock).toMatch(/\[class\*="ring-zinc-6"\]/);
  });

  it("still flips dark zinc/slate TEXT (the pre-existing half of the pair)", () => {
    expect(lightBlock).toMatch(/\[class\*="text-zinc-"\]/);
    expect(lightBlock).toMatch(/\[class\*="text-slate-"\]/);
  });

  it("keeps the original black/onyx/obsidian surface overrides intact", () => {
    expect(lightBlock).toMatch(/\.bg-black/);
    expect(lightBlock).toMatch(/\.bg-onyx/);
    expect(lightBlock).toMatch(/\.bg-obsidian/);
  });
});

describe("light mode — no unpaired dark family may be introduced", () => {
  /**
   * Guard against the next instance of this bug class: any neutral family whose
   * dark TEXT is handled must also have its dark BACKGROUND handled.
   */
  it("every family with a dark text override also has a dark background override", () => {
    const families = ["zinc", "slate", "neutral", "gray", "stone"];
    const unpaired = families.filter((fam) => {
      const textHandled = lightBlock.includes(`text-${fam}-`);
      const bgHandled =
        lightBlock.includes(`bg-${fam}-8`) || lightBlock.includes(`bg-${fam}-9`);
      return textHandled && !bgHandled;
    });
    expect(unpaired).toEqual([]);
  });
});
