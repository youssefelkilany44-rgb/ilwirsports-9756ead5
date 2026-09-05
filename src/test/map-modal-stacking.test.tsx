/**
 * Regression: maps must never sit above modals/drawers, and any open
 * PremiumSheet must freeze the underlying Leaflet container so it can't
 * intercept taps or wheel-scroll.
 *
 * Covers all routes that mount a Leaflet map (SessionMapView on
 * /sessions, /sessions/$id; VenueMapPicker on /sessions/new and edit
 * sheets) by exercising the shared CSS contract once.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PremiumSheet } from "@/components/ui/ilwir/PremiumSheet";

const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");

afterEach(() => {
  cleanup();
  document.body.className = "";
  delete document.body.dataset.modalOpenCount;
});

describe("Map ↔ modal stacking & pointer-event guard", () => {
  it("isolates Leaflet's stacking context so panes can't escape above overlays", () => {
    expect(css).toMatch(/\.leaflet-container\s*{[^}]*isolation:\s*isolate/);
    expect(css).toMatch(/\.leaflet-container\s*{[^}]*z-index:\s*0/);
  });

  it("disables map pointer/touch events globally while a modal is open", () => {
    // Foreground maps opt out via `.leaflet-active`, so the freeze rule targets
    // `.leaflet-container:not(.leaflet-active)` — only BACKGROUND maps freeze.
    expect(css).toMatch(
      /body\.modal-open\s+\.leaflet-container(:not\(\.leaflet-active\))?\s*{[^}]*pointer-events:\s*none/,
    );
    expect(css).toMatch(
      /body\.modal-open\s+\.leaflet-container(:not\(\.leaflet-active\))?\s*{[^}]*touch-action:\s*none/,
    );
  });

  it("PremiumSheet renders above Leaflet's max pane z-index (700)", () => {
    const { getByRole } = render(
      <PremiumSheet open onClose={() => {}} title="Test">
        body
      </PremiumSheet>,
    );
    const dialog = getByRole("dialog");
    // Leaflet panes reach 700, but .leaflet-container carries isolation:isolate
    // and z-index:0 (asserted above), so those panes are trapped in their own
    // stacking context and never compete with the dialog. What must hold is that
    // the sheet sits on the shared dialog layer, which outranks the nav.
    // Pinning the literal z-[100] broke when the layer scale landed; assert the
    // token and its floor instead.
    expect(dialog.className).toMatch(/z-\[var\(--z-dialog/);
    const layers = readFileSync("src/styles.css", "utf8");
    const dialogZ = Number(layers.match(/--z-dialog:\s*(\d+)/)?.[1]);
    const navZ = Number(layers.match(/--z-nav:\s*(\d+)/)?.[1]);
    expect(dialogZ).toBeGreaterThan(navZ);
    expect(dialogZ).toBeGreaterThanOrEqual(100);
  });

  it("toggles body.modal-open while open and clears it on close", () => {
    const { rerender, unmount } = render(
      <PremiumSheet open onClose={() => {}}>
        x
      </PremiumSheet>,
    );
    expect(document.body.classList.contains("modal-open")).toBe(true);
    rerender(
      <PremiumSheet open={false} onClose={() => {}}>
        x
      </PremiumSheet>,
    );
    expect(document.body.classList.contains("modal-open")).toBe(false);
    unmount();
  });

  it("ref-counts nested sheets so the guard only lifts after the last one closes", () => {
    const { rerender, unmount } = render(
      <>
        <PremiumSheet open onClose={() => {}}>
          a
        </PremiumSheet>
        <PremiumSheet open onClose={() => {}}>
          b
        </PremiumSheet>
      </>,
    );
    expect(document.body.classList.contains("modal-open")).toBe(true);
    rerender(
      <>
        <PremiumSheet open onClose={() => {}}>
          a
        </PremiumSheet>
        <PremiumSheet open={false} onClose={() => {}}>
          b
        </PremiumSheet>
      </>,
    );
    // One sheet still open => guard must remain on.
    expect(document.body.classList.contains("modal-open")).toBe(true);
    unmount();
    expect(document.body.classList.contains("modal-open")).toBe(false);
  });
});
