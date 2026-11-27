import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DuaSheet, type Dua } from "@/components/deen/DuaSheet";

vi.mock("@/lib/i18n", () => {
  const t = (key: string, values?: Record<string, unknown>) => key === "deen.dua.position"
    ? String(values?.current) + "/" + String(values?.total)
    : key + (values?.name ? ":" + String(values.name) : "");
  return { useI18n: () => ({ t, dir: "ltr" }) };
});
vi.mock("@/lib/haptics", () => ({ haptic: vi.fn() }));
vi.mock("@/components/ui/ilwir", () => ({
  PremiumSheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}));
vi.mock("embla-carousel-react", async () => {
  const { useRef, useCallback } = await import("react");
  return {
    default: () => {
      const node = useRef<HTMLDivElement | null>(null);
      const snap = useRef(0);
      const listeners = useRef(new Map<string, Set<() => void>>());
      const ref = useCallback((element: HTMLDivElement | null) => { node.current = element; }, []);
      const engine = useRef({
        slideNodes: () => Array.from(node.current?.querySelectorAll<HTMLElement>("[data-dua-id]") ?? []),
        selectedScrollSnap: () => snap.current,
        scrollProgress: () => snap.current / Math.max(1, (node.current?.children[0]?.children.length ?? 1) - 1),
        on: (name: string, callback: () => void) => {
          const list = listeners.current.get(name) ?? new Set();
          list.add(callback);
          listeners.current.set(name, list);
        },
        off: (name: string, callback: () => void) => listeners.current.get(name)?.delete(callback),
        reInit: () => {
          snap.current = 0;
          listeners.current.get("reInit")?.forEach((callback) => callback());
        },
        scrollTo: (index: number) => {
          snap.current = index;
          listeners.current.get("select")?.forEach((callback) => callback());
          listeners.current.get("scroll")?.forEach((callback) => callback());
        },
        scrollPrev: () => {
          snap.current -= 1;
          listeners.current.get("select")?.forEach((callback) => callback());
        },
        scrollNext: () => {
          snap.current += 1;
          listeners.current.get("select")?.forEach((callback) => callback());
        },
      });
      return [ref, engine.current];
    },
  };
});

const duas: Dua[] = [
  { id: "one", slug: "patience", title: "Patience", arabic: "أ", transliteration: "Sabr", meaning: "Patience during difficulty", category: "patience", audio_url: "https://example.test/dua.mp3" },
  { id: "two", slug: "before-match", title: "Before match", arabic: "ب", transliteration: "Bismillah", meaning: "Beginning", category: "before-match" },
  { id: "three", slug: "strength", title: "Strength", arabic: "ج", transliteration: null, meaning: "Strength and patience", category: "strength" },
];

function renderReader(overrides: Partial<React.ComponentProps<typeof DuaSheet>> = {}) {
  const props = {
    open: true, onClose: vi.fn(), duas, bookmarks: new Set<string>(),
    onToggleBookmark: vi.fn(), onPositionChange: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<DuaSheet {...props} />) };
}
function activeSlide() {
  return screen.getByRole("group");
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Dua reader local search and selection", () => {
  it("opens the explicit featured identity instead of an old resume index", () => {
    const { props } = renderReader({ initialIndex: 2, initialDuaId: "one" });
    expect(within(activeSlide()).getByText("Patience")).toBeTruthy();
    expect(props.onPositionChange).not.toHaveBeenCalled();
  });

  it("keeps selected identity when ranked results reorder and clearing restores its canonical position", () => {
    const { props } = renderReader({ initialIndex: 2 });
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "patience" } });
    expect(within(activeSlide()).getByText("Strength")).toBeTruthy();
    fireEvent.change(input, { target: { value: "beginning" } });
    expect(within(activeSlide()).getByText("Before match")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "deen.dua.clearSearch" }));
    expect(within(activeSlide()).getByText("Strength")).toBeTruthy();
    expect(props.onPositionChange).not.toHaveBeenCalled();
  });

  it("persists the original category index only after intentional navigation", () => {
    const { props } = renderReader({ initialDuaId: "one" });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "patience" } });
    expect(props.onPositionChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /^deen.dua.nextNamed/ }));
    expect(within(activeSlide()).getByText("Strength")).toBeTruthy();
    expect(props.onPositionChange).toHaveBeenCalledTimes(1);
    expect(props.onPositionChange).toHaveBeenCalledWith("all", 2, duas[2].id);
  });

  it("keeps search inside the selected bookmark category and shows an honest empty state", () => {
    const { props } = renderReader({ initialCategory: "saved", bookmarks: new Set(["two"]) });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "patience" } });
    expect(screen.getAllByText("deen.dua.noSearchResults").length).toBeGreaterThan(0);
    expect(screen.queryByRole("group")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "deen.dua.clearSearch" }));
    expect(within(activeSlide()).getByText("Before match")).toBeTruthy();
    expect(props.onPositionChange).not.toHaveBeenCalled();
  });

  it("disposes pending audio on close and ignores obsolete completion", async () => {
    let resolvePlay!: () => void;
    const pause = vi.fn();
    const load = vi.fn();
    const removeAttribute = vi.fn();
    class MockAudio {
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      pause = pause;
      load = load;
      removeAttribute = removeAttribute;
      play = () => new Promise<void>((resolve) => { resolvePlay = resolve; });
    }
    vi.stubGlobal("Audio", MockAudio);
    const { props, rerender } = renderReader();
    fireEvent.click(within(activeSlide()).getByRole("button", { name: /^deen.dua.playAudio/ }));
    rerender(<DuaSheet {...props} open={false} />);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(removeAttribute).toHaveBeenCalledWith("src");
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => { resolvePlay(); });
    rerender(<DuaSheet {...props} open />);
    expect(within(activeSlide()).getByRole("button", { name: /^deen.dua.playAudio/ })).toBeTruthy();
  });
});
