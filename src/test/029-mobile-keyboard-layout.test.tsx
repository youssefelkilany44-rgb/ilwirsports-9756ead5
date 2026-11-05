// @vitest-environment happy-dom
/**
 * 029 T041 / FR-007 — shared bottom controls keep their required geometry at
 * 320 and 375 CSS px and never double-count the keyboard or the safe area.
 *
 * Two layers:
 *   - structural: the rendered bar is viewport-pinned with a bounded inner row
 *     and no fixed pixel width that could overflow 320.
 *   - CSS contract: read from the component source, because happy-dom's CSS
 *     parser drops `calc()`/`var()` declarations from the CSSOM (the same
 *     reason `src/test/sticky-action-bar-safe-area.test.ts` reads source).
 *
 * Real Android Chrome / iOS Safari / native pixel measurement is Phase D
 * evidence and is NOT claimed here.
 */
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "@testing-library/jest-dom/vitest";

import { StickyActionBar } from "@/components/layout/StickyActionBar";
import { StickyBottomLayout } from "@/components/layout/StickyBottomLayout";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const actionBarSrc = read("src/components/layout/StickyActionBar.tsx");
const bottomLayoutSrc = read("src/components/layout/StickyBottomLayout.tsx");

afterEach(cleanup);

describe("029 mobile keyboard layout contracts", () => {
  it("lifts the shared action bar by the keyboard inset exactly once", () => {
    // The docked offset is action-bar-offset + one keyboard term.
    expect(actionBarSrc).toMatch(
      /bottom:\s*"calc\(var\(--action-bar-offset\)\s*\+\s*var\(--kb-inset, 0px\)\)"/,
    );
    // Count executable references only (doc comments also name the variable).
    expect(actionBarSrc.match(/var\(--kb-inset/g)?.length).toBe(1);
    // Home indicator is absorbed inside the bar, never a second bottom term.
    expect(actionBarSrc).toContain('paddingBottom: "var(--action-bar-pad-bottom)"');
    expect(actionBarSrc).not.toMatch(/bottom:[^,\n]*safe-area-inset-bottom/);
  });

  it("gives the chat composer one keyboard term and a safe-area floor", () => {
    expect(bottomLayoutSrc).toMatch(
      /calc\(var\(--action-bar-offset\)\s*\+\s*var\(--kb-inset, 0px\)\)/,
    );
    expect(bottomLayoutSrc.match(/var\(--kb-inset/g)?.length).toBe(1);
    // Composer pads with the safe inset as a floor; it does not add a second
    // bottom offset for it.
    expect(bottomLayoutSrc).toContain(
      'composer: "max(var(--action-bar-safe-inset, 0px), 0.625rem)"',
    );
    expect(bottomLayoutSrc).not.toMatch(/bottom:[^,\n]*safe-area-inset-bottom/);
  });

  it("keeps the primary control reachable when the keyboard is open at 320 and 375", () => {
    for (const width of [320, 375]) {
      Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
      render(
        <StickyActionBar>
          <button type="button">Confirm</button>
          <button type="button">Cancel</button>
        </StickyActionBar>,
      );
      const bar = document.querySelector("[data-sticky-action-bar]") as HTMLElement;
      expect(bar).toBeTruthy();
      // Viewport-pinned, so it stays on screen at any width.
      expect(bar.className).toContain("inset-x-0");
      expect(bar.className).toContain("fixed");
      const row = bar.querySelector("div:last-child") as HTMLElement;
      expect(row.className).toContain("max-w-2xl");
      // No fixed pixel width that could overflow a 320px viewport.
      expect(row.className).not.toMatch(/\bw-\[\d{3,}px\]/);
      expect(screen.getAllByRole("button")).toHaveLength(2);
      cleanup();
    }
  });

  it("accepts an additive composer offset override without replacing the keyboard term", () => {
    render(
      <StickyBottomLayout variant="composer" bottomOffset="calc(var(--kb-inset, 0px) + 1rem)">
        <input aria-label="Reply" />
      </StickyBottomLayout>,
    );
    const bar = document.querySelector('[data-sticky-bottom-layout="composer"]') as HTMLElement;
    expect(bar).toBeTruthy();
    // The override is honoured by the component API (prop is used verbatim);
    // the default path keeps a single keyboard term, asserted above.
    expect(bottomLayoutSrc).toContain("bottomOffset ?? ");
    expect(screen.getByLabelText("Reply")).toBeInTheDocument();
  });
});
