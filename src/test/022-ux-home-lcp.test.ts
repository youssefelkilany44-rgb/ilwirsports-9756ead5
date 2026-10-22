/**
 * T081 / D11-F2 — `/` LCP 2666 ms against a 2500 ms budget.
 *
 * The Phase D trace is unambiguous about where the time goes: TTFB 230 ms and
 * load 30 ms are fine, **load delay is 2364 ms**. The LCP element's resource is
 * discovered late.
 *
 * There is no above-the-fold image on `/` — every component in the first
 * screenful was checked and none renders one. So the LCP element is the hero
 * `<h1>`, and its "resource" is the JavaScript that has to run before the
 * element is allowed to paint at all: the hero sits inside `AboveFoldReveal`,
 * whose `item` variant starts at `opacity: 0`. The server HTML therefore
 * contains an invisible `<h1>`, and Lighthouse will not record an LCP for an
 * element that is not painted. The paint is gated behind hydration.
 *
 * The fix is to stop gating the LCP candidate. The staggered entrance motion
 * stays for the cards below, where the effect actually reads.
 *
 * Source: specs/021-trust-admin-mcp-closure/evidence/phase-d/d11-perf-a11y-seo.md
 * §1 (the trace) and §2 (D11-F2).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..", "..");
const HOME = "src/routes/_tabs.index.tsx";
const ROOT_ROUTE = "src/routes/__root.tsx";

const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

/**
 * Source with comments removed. Needed because the doc comments in these files
 * legitimately name the very tokens the assertions look for — a comment
 * explaining why the h1 must not be gated mentions `<h1>`, and counting it
 * would make the guard fail on the explanation rather than the defect.
 */
const readCode = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");

/** Index range of a JSX element's opening tag to its matching close. */
function tagRange(src: string, openNeedle: string, tag: string): [number, number] {
  const open = src.indexOf(openNeedle);
  expect(open, `${openNeedle} not found`).toBeGreaterThan(-1);
  const openTag = new RegExp(`<${tag}[\\s>]`);
  const closeTag = new RegExp(`</${tag}>`);
  let depth = 0;
  let i = open;
  for (;;) {
    const nextOpen = openTag.exec(src.slice(i));
    const nextClose = closeTag.exec(src.slice(i));
    if (!nextClose) throw new Error(`unbalanced <${tag}>`);
    if (nextOpen && nextOpen.index < nextClose.index) {
      depth += 1;
      i += nextOpen.index + 1;
    } else {
      depth -= 1;
      i += nextClose.index + nextClose[0].length;
      if (depth === 0) return [open, i];
    }
  }
}

describe("T081 the LCP candidate is not gated behind hydration", () => {
  it("the hero section holding the h1 renders outside AboveFoldReveal", () => {
    const src = read(HOME);
    const h1 = src.indexOf("<h1");
    expect(h1, "home has no h1").toBeGreaterThan(-1);

    const [revealOpen, revealClose] = tagRange(src, "<AboveFoldReveal>", "AboveFoldReveal");
    expect(
      h1 > revealOpen && h1 < revealClose,
      "the hero h1 is still inside AboveFoldReveal, so it cannot paint until JS runs — " +
        "that is the 2364 ms load delay",
    ).toBe(false);
  });

  it("nothing that renders the hero applies an initial hidden/opacity-0 state", () => {
    const src = read(HOME);
    const h1 = src.indexOf("<h1");
    // Walk back to the enclosing <section and confirm no motion gate sits on it.
    const sectionStart = src.lastIndexOf("<section", h1);
    expect(sectionStart).toBeGreaterThan(-1);
    const sectionOpenTag = src.slice(sectionStart, src.indexOf(">", sectionStart));
    expect(sectionOpenTag).not.toMatch(/initial=|variants=|animate=/);
    expect(sectionOpenTag).not.toMatch(/opacity-0|style=\{[^}]*opacity:\s*0/);
  });

  it("the entrance motion still exists for the cards below the hero", () => {
    // The fix must not delete the design effect — only move it off the LCP text.
    const src = read(HOME);
    expect(src).toContain("<AboveFoldReveal>");
    expect(src).toContain('initial="hidden"');
    expect(src).toContain('animate="show"');
  });

  it("the h1 is still the only h1, and it is a real text node", () => {
    const src = readCode(HOME);
    expect(src.match(/<h1[\s>]/g) ?? []).toHaveLength(1);
    const h1 = src.indexOf("<h1");
    const h1Close = src.indexOf("</h1>", h1);
    const inner = src.slice(h1, h1Close);
    expect(inner).toContain("{t(");
  });
});

describe("T081 the font stylesheet is preloaded, not merely discovered", () => {
  it("the Google Fonts stylesheet has a matching preload", () => {
    const src = read(ROOT_ROUTE);
    const href = src.match(/href:\s*"(https:\/\/fonts\.googleapis\.com[^"]+)"/);
    expect(href, "no Google Fonts stylesheet in the root head").toBeTruthy();
    const url = href![1];
    // A preload for the same URL raises its priority above a plain stylesheet
    // discovery, which is the whole point when the webfont is on the LCP path.
    expect(src, `no preload for ${url}`).toMatch(
      new RegExp(`rel:\\s*"preload"[^}]*${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
    );
  });

  it("the preload is declared as a style, not a generic fetch", () => {
    const src = read(ROOT_ROUTE);
    const preloads = src.match(/rel:\s*"preload"[^}]*\}/g) ?? [];
    const fontPreload = preloads.find((p) => p.includes("fonts.googleapis.com"));
    expect(fontPreload, "no font preload block").toBeTruthy();
    expect(fontPreload!).toMatch(/as:\s*"style"/);
  });
});
