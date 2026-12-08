/**
 * Sticky bottom bars DOCK — no see-through strip under or around them.
 *
 * Owner report (PDP /product/ilwir-obsidian-energy, mobile): the Buy bar sat
 * 16px above the viewport edge and an FAQ row was visible AND tappable in the
 * gap beneath it. Same class: on any route without BottomNav, a bar at
 * `bottom: var(--action-bar-offset)` floated ~90px (nav height + 18px gap)
 * over live content.
 *
 * Rule (styles.css):
 *   nav rendered  -> --action-bar-offset = --bottom-nav-h (bar sits ON the nav)
 *   nav absent    -> --action-bar-offset = 0px, bar pads itself with
 *                    --action-bar-pad-bottom = max(env(safe-area-inset-bottom), 12px)
 * keyed on `:root:not(:has([data-bottom-nav]))` — BottomNav is the only
 * element carrying that attribute and it is SSR-rendered.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import React from "react";
import { StickyActionBar } from "@/components/layout/StickyActionBar";
import { StickyBottomLayout } from "@/components/layout/StickyBottomLayout";
import { SafeBottomContainer, SafeScrollPadding } from "@/components/layout/SafeBottomContainer";

const read = (p: string) => readFileSync(p, "utf8");
const CSS = read("src/styles.css");

function rootBlock(): string {
  const start = CSS.indexOf(":root {\n  --radius");
  return CSS.slice(start, CSS.indexOf("\n}\n", start));
}

function navlessBlock(): string {
  const start = CSS.indexOf(":root:not(:has([data-bottom-nav]))");
  expect(start, "nav-less docking rule must exist").toBeGreaterThan(-1);
  return CSS.slice(start, CSS.indexOf("}", start));
}

afterEach(() => cleanup());


describe("styles.css docking tokens", () => {
  it("with the nav rendered, bars sit directly on it — no transparent gap", () => {
    const root = rootBlock();
    expect(root).toMatch(/--action-bar-offset:\s*var\(--bottom-nav-h\);/);
    // NEGATIVE CONTROL: the old nav + 18px gap formula left a see-through strip.
    expect(root).not.toContain("--action-bar-offset: calc(var(--bottom-nav-h) + var(--action-bar-gap))");
    expect(root).toMatch(/--action-bar-safe-inset:\s*0px;/);
    expect(root).toMatch(/--action-bar-pad-bottom:\s*0\.75rem;/);
  });

  it("with no nav rendered, bars dock at 0 and absorb the home indicator themselves", () => {
    const block = navlessBlock();
    expect(block).toMatch(/--action-bar-offset:\s*0px;/);
    expect(block).toContain("--action-bar-safe-inset: env(safe-area-inset-bottom, 0px);");
    expect(block).toContain("--action-bar-pad-bottom: max(env(safe-area-inset-bottom, 0px), 0.75rem);");
  });

  it("the rule keys off the attribute BottomNav actually renders", () => {
    const nav = read("src/components/layout/BottomNav.tsx");
    expect(nav).toMatch(/<nav[\s\S]{0,120}data-bottom-nav/);
    expect(nav).toContain("if (isPdp) return null");
  });
});

describe("shared bar primitives read the docking tokens", () => {
  // jsdom's CSSOM rejects calc(var(...)) values, so inspect the element the
  // forwardRef render function returns — the exact props React would apply.
  type Rendered = { props: { style?: React.CSSProperties; className?: string } };
  const renderOf = (C: unknown, props: Record<string, unknown>): Rendered =>
    (C as { render: (p: unknown, r: unknown) => Rendered }).render(props, null);
  const DOCKED = "calc(var(--action-bar-offset) + var(--kb-inset, 0px))";

  it("StickyActionBar docks on the offset and pads with --action-bar-pad-bottom", () => {
    const el = renderOf(StickyActionBar, { children: "x" });
    expect(el.props.style?.bottom).toBe(DOCKED);
    expect(el.props.style?.paddingBottom).toBe("var(--action-bar-pad-bottom)");
    expect(el.props.className).not.toMatch(/\bpb-3\b/);
  });

  it("StickyBottomLayout cta/composer variants pad for the safe area; raw stays untouched", () => {
    const cta = renderOf(StickyBottomLayout, { variant: "cta" });
    const composer = renderOf(StickyBottomLayout, { variant: "composer" });
    const raw = renderOf(StickyBottomLayout, { variant: "raw" });
    expect(cta.props.style?.bottom).toBe(DOCKED);
    expect(cta.props.style?.paddingBottom).toBe("var(--action-bar-pad-bottom)");
    expect(composer.props.style?.paddingBottom).toBe("max(var(--action-bar-safe-inset, 0px), 0.625rem)");
    expect(raw.props.style?.paddingBottom).toBeUndefined();
    expect(cta.props.className).not.toMatch(/\bpb-3\b/);
  });

  it("SafeBottomContainer docks and pads; SafeScrollPadding reserves from the dock point", () => {
    const sbc = renderOf(SafeBottomContainer, {});
    const ssp = renderOf(SafeScrollPadding, { withActionBar: true });
    expect(sbc.props.style?.bottom).toBe(DOCKED);
    expect(sbc.props.style?.paddingBottom).toBe("var(--action-bar-safe-inset, 0px)");
    expect(String(ssp.props.style?.paddingBottom)).toContain("var(--action-bar-offset)");
    expect(String(ssp.props.style?.paddingBottom)).not.toContain("--action-bar-gap");
  });

  it("renders in the DOM without throwing (smoke)", () => {
    const { container } = render(<StickyActionBar>x</StickyActionBar>);
    expect(container.querySelector("[data-sticky-action-bar]")).toBeTruthy();
  });
});

describe("route bars dock (no floating strip on nav-less routes)", () => {
  it("PDP: bar flush at offset 0 + kb-inset, page pad = measured bar height + small gap", () => {
    const pdp = read("src/components/store/ProductDetail.tsx");
    expect(pdp).toContain('"--action-bar-offset": "0px"');
    expect(pdp).toContain('bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))"');
    expect(pdp).toContain('paddingBottom: "var(--action-bar-pad-bottom)"');
    expect(pdp).toContain("pb-[calc(var(--action-bar-offset)+var(--pdp-buy-bar-height,9rem)+0.75rem)]");
  });

  it("tournaments/new: bar uses the docking token, keyboard lift and in-bar safe padding", () => {
    const t = read("src/routes/tournaments.new.tsx");
    expect(t).toContain('bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))"');
    expect(t).toContain('paddingBottom: "max(var(--action-bar-pad-bottom), 1rem)"');
    expect(t).not.toContain('style={{ bottom: "var(--action-bar-offset)"');
  });

  it("sessions/:id/info: bars sit on the nav (route keeps BottomNav), never under it", () => {
    const info = read("src/routes/sessions_.$sessionId.info.tsx");
    const docked = info.match(/bottom: "calc\(var\(--action-bar-offset\) \+ var\(--kb-inset, 0px\)\)"/g) ?? [];
    expect(docked.length).toBe(2);
    // NEGATIVE CONTROL: raw kb-inset bottom put the bar beneath the z-40 nav.
    expect(info).not.toContain('bottom: "var(--kb-inset, 0px)"');
  });

  it("sessions/:id/chat: composer + read-only bar dock flush with an opaque backing", () => {
    const chat = read("src/routes/sessions_.$sessionId.chat.tsx");
    const docked = chat.match(/bottom: "var\(--kb-inset, 0px\)",\n\s*paddingBottom: "max\(env\(safe-area-inset-bottom, 0px\), 0\.75rem\)"/g) ?? [];
    expect(docked.length).toBe(2);
    expect(chat).not.toContain('style={{ bottom: "var(--composer-offset)" }}');
    expect(chat).toContain("fixed inset-x-0 z-30 bg-background/90 px-3 pt-2 backdrop-blur-md");
  });
});

describe("T083 PDP compact budget (additive, docking untouched)", () => {
  it("PDP: sticky bar is a single Add to cart line inside the ≤80px budget", () => {
    const pdp = read("src/components/store/ProductDetail.tsx");
    // Muse review: the repeated name/price header is hidden; the price rides in the CTA.
    expect(pdp).toContain('data-testid="pdp-sticky-meta"');
    expect(pdp).toContain('className="hidden min-w-0 items-baseline');
    expect(pdp).toContain('data-testid="pdp-sticky-price"');
    expect(pdp).toContain("px-3 min-[360px]:px-4 pt-2 shadow-");
  });
});
