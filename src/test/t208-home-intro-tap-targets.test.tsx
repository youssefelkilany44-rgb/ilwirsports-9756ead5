import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";

/**
 * T-014-208 — the homepage trust row's tap targets.
 *
 * MEASURED, two independent harnesses (T-014-140 `ux-audit`, T-014-091
 * `store-matrix`), both on `https://ilwirsports.app/`:
 *
 *     About    34x18      Contact  45x18
 *     Privacy  40x18      Terms    34x18
 *
 * WCAG 2.5.8 asks for 44x44. Constitution XIV is a MUST: "Premium styling MUST
 * NOT be paid for with contrast, tap-target size, or keyboard and screen-reader
 * access."
 *
 * The fix is `tap-44`, the utility this codebase already uses for its dense
 * chip rails: it grows only the hit area to 44x44 via an absolutely positioned
 * pseudo-element, so the 12px type and the row's density stay exactly as they
 * were. That the utility really does expand the hit area in a real browser is
 * not assumed here — `scripts/store-matrix.mjs` measures it on live elements
 * (it reads the `::after` min-width/min-height from computed style), which is
 * why 138 of its 190 original target "offenders" were correctly excluded as
 * 36px icons sitting inside 44px parents.
 *
 * This component cannot be measured in the local browser: `/` is shadowed in
 * `wrangler dev` by the native shell (public/index.html), which redirects to
 * production, and the home route's other branches render in place of
 * <HomeIntro /> without a Supabase connection. So the class contract is pinned
 * here and the geometry is proven by the harness.
 */

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ t: (key: string) => key }),
}));

const { HomeIntro } = await import("@/components/home/HomeIntro");

/**
 * Every interactive element that is neither `tap-44` nor at least 44px tall by
 * its own classes. This is the detector; the negative control below proves it
 * can actually fail.
 */
function uncoveredTargets(container: HTMLElement): string[] {
  const out: string[] = [];
  for (const el of container.querySelectorAll("a, button, [role=button]")) {
    const cls = el.getAttribute("class") ?? "";
    const covered = cls.includes("tap-44") || /min-h-\[44px\]/.test(cls) || /\bh-11\b/.test(cls);
    if (!covered) out.push(`${el.tagName}:${(el.textContent ?? "").trim().slice(0, 20)}`);
  }
  return out;
}

afterEach(cleanup);

describe("T-014-208 — homepage trust row meets the 44px minimum", () => {
  it("covers every interactive element in the intro", () => {
    const { container } = render(<HomeIntro />);
    expect(uncoveredTargets(container)).toEqual([]);
  });

  it("covers the four trust-row links specifically", () => {
    const { container } = render(<HomeIntro />);
    const trust = ["/about", "/contact", "/privacy", "/terms"];
    for (const href of trust) {
      const a = container.querySelector(`a[href="${href}"]`);
      expect(a, `${href} must render`).not.toBeNull();
      expect(a!.getAttribute("class"), `${href} must carry tap-44`).toContain("tap-44");
    }
  });

  it("leaves the visual density alone", () => {
    // The whole point of tap-44 over resizing: the row must not grow. If a
    // future edit "fixes" this by adding min-h-[44px] to the links, the 12px
    // row becomes a 44px-tall stack of four links and the layout is gone.
    const { container } = render(<HomeIntro />);
    for (const href of ["/about", "/contact", "/privacy", "/terms"]) {
      const cls = container.querySelector(`a[href="${href}"]`)!.getAttribute("class")!;
      expect(cls).not.toMatch(/min-h-\[44px\]/);
      expect(cls).not.toMatch(/\bh-11\b/);
    }
  });

  it("NEGATIVE CONTROL — the detector fails on an uncovered link", () => {
    const fixture = document.createElement("div");
    fixture.innerHTML = `<a href="/about" class="underline-offset-4">About</a>`;
    expect(uncoveredTargets(fixture)).toEqual(["A:About"]);
  });

  it("the tap-44 utility really does guarantee 44x44", () => {
    // Pins the mechanism, not just the class name. If someone redefines tap-44
    // to 32px, every surface that relies on it silently regresses.
    const css = readFileSync("src/styles.css", "utf8");
    const block = css.slice(css.indexOf(".tap-44::after"), css.indexOf(".tap-44::after") + 400);
    expect(block).toContain("min-width: 44px");
    expect(block).toContain("min-height: 44px");
    expect(block).toContain("position: absolute");
  });
});
