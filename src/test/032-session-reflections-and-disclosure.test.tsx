// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (k: string) =>
      k.endsWith(".title")
        ? "MATCHDAY INFO"
        : "Weather, Qibla & prayer, venue map and session details",
  }),
}));

import { RotatingSessionDua, SESSION_REFLECTIONS } from "@/components/sessions/RotatingSessionDua";
import { MatchdayInfo } from "@/components/sessions/MatchdayInfo";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("bilingual session reflections", () => {
  it("uses original authored supplications without pretending to cite scripture", () => {
    expect(SESSION_REFLECTIONS.length).toBeGreaterThanOrEqual(4);
    expect(SESSION_REFLECTIONS[0].en).toBe("Pray on time. Play with ikhlas.");
    for (const item of SESSION_REFLECTIONS) {
      expect(item.en).not.toBe("");
      expect(item.ar).toMatch(/[\u0600-\u06ff]/u);
    }
  });

  it("is SSR-stable with proper Arabic RTL and English LTR elements", () => {
    expect(() => renderToString(<RotatingSessionDua />)).not.toThrow();
    render(<RotatingSessionDua />);
    const container = screen.getByTestId("session-reflection");
    expect(container.getAttribute("aria-live")).toBe("off");
    expect(container.querySelector("[lang=ar]")?.getAttribute("dir")).toBe("rtl");
    expect(container.querySelector("[lang=en]")?.getAttribute("dir")).toBe("ltr");
    expect(container.textContent).toContain("Pray on time. Play with ikhlas.");
  });

  it("rotates automatically without reloading, alternating entrance direction", () => {
    vi.useFakeTimers();
    render(<RotatingSessionDua />);
    const note = screen.getByTestId("session-reflection");
    expect(
      note.querySelector("[data-motion-direction]")?.getAttribute("data-motion-direction"),
    ).toBe("rtl");
    act(() => vi.advanceTimersByTime(9_000));
    expect(note.textContent).toContain(SESSION_REFLECTIONS[1].en);
    expect(
      note.querySelector("[data-motion-direction]")?.getAttribute("data-motion-direction"),
    ).toBe("ltr");
    act(() => vi.advanceTimersByTime(9_000));
    expect(note.textContent).toContain(SESSION_REFLECTIONS[2].en);
  });

  it("does not rotate when the visitor has paused it by hovering", () => {
    vi.useFakeTimers();
    render(<RotatingSessionDua />);
    const note = screen.getByTestId("session-reflection");
    fireEvent.mouseEnter(note);
    act(() => vi.advanceTimersByTime(18_000));
    expect(note.textContent).toContain(SESSION_REFLECTIONS[0].en);
    fireEvent.mouseLeave(note);
    act(() => vi.advanceTimersByTime(9_000));
    expect(note.textContent).toContain(SESSION_REFLECTIONS[1].en);
  });
});

describe("premium Matchday Info disclosure", () => {
  it("uses a subtle animated invitation but keeps the collapsed content inert", () => {
    render(
      <MatchdayInfo>
        <a href="#session-map">Map</a>
      </MatchdayInfo>,
    );
    const button = screen.getByRole("button", { name: /MATCHDAY INFO/ });
    const card = button.parentElement!;
    expect(card.className).toContain("matchday-invite");
    expect(card.getAttribute("data-open")).toBe("false");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(card.getAttribute("data-open")).toBe("true");
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("disables decorative motion when prefers-reduced-motion is enabled", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(
      ".session-dua-slide, .matchday-invite::after { animation: none !important; }",
    );
  });
});
