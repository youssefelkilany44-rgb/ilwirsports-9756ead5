/**
 * End-to-end (component-level) test: /play Adsterra retry re-injects the
 * vendor script AND clears the on-page error state after a successful load.
 *
 * We intercept `document.createElement('script')` to control onload/onerror
 * and to count how many <script> elements the component has appended to its
 * host. The AdSlot placeholder is mocked to avoid pulling AdSense loader.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";

vi.mock("@/components/ads/AdSlot", () => ({
  AdSlot: () => <div data-testid="mock-adslot-placeholder" />,
}));

import { AdsterraNativeBanner } from "@/components/ads/AdsterraNativeBanner";

const HASH = "abcdef0123456789abcdef0123456789";
const URL = `https://cdn.example.com/${HASH}/invoke.js`;
const CID = `container-${HASH}`;

type FakeScript = HTMLScriptElement & {
  triggerLoad: () => void;
  triggerError: () => void;
};

function installScriptInterceptor(): { scripts: FakeScript[]; restore: () => void } {
  const scripts: FakeScript[] = [];
  const realCreate = document.createElement.bind(document);
  const spy = vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    const el = realCreate(tag) as HTMLElement;
    if (tag.toLowerCase() === "script") {
      const s = el as FakeScript;
      // Break happy-dom's auto-fetch on appendChild: store src as a plain
      // property so setting it never enqueues a network request.
      let srcVal = "";
      Object.defineProperty(s, "src", {
        configurable: true,
        get: () => srcVal,
        set: (v: string) => {
          srcVal = String(v);
        },
      });
      s.triggerLoad = () => s.onload?.(new Event("load"));
      s.triggerError = () => s.onerror?.(new Event("error"));
      scripts.push(s);
    }
    return el as never;
  });
  return { scripts, restore: () => spy.mockRestore() };
}

describe("AdsterraNativeBanner — retry re-injects + clears error", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("shows error card with retry, then clears it after a successful reload", async () => {
    const { scripts, restore } = installScriptInterceptor();
    try {
      render(
        <AdsterraNativeBanner enabled={true} scriptUrl={URL} containerId={CID} />,
      );

      // 1) Initial injection: exactly one <script> appended pointing at URL.
      expect(scripts).toHaveLength(1);
      expect(scripts[0].src).toBe(URL);

      // 2) Simulate script FAIL → error card visible with retry button + diagnostics.
      act(() => scripts[0].triggerError());
      const errCard = await screen.findByTestId("play-adsterra-error");
      expect(errCard.getAttribute("data-adsterra-failure-kind")).toBe("error");
      expect(errCard.getAttribute("data-retry-count")).toBe("0");
      expect(screen.getByTestId("play-adsterra-diag-url").textContent).toBe(URL);
      expect(screen.getByTestId("play-adsterra-diag-cid").textContent).toBe(CID);

      // 3) Click Retry → useEffect re-runs and a SECOND <script> is appended.
      act(() => {
        fireEvent.click(screen.getByTestId("play-adsterra-retry"));
      });
      expect(scripts).toHaveLength(2);
      expect(scripts[1].src).toBe(URL);
      // Error card still shown while the new attempt is loading.
      expect(screen.queryByTestId("play-adsterra-error")).toBeNull();

      // 4) Successful load on the retry → error card is cleared and stays cleared.
      act(() => scripts[1].triggerLoad());
      expect(screen.queryByTestId("play-adsterra-error")).toBeNull();
    } finally {
      restore();
    }
  });

  it("distinguishes timeout from script error in the on-page diagnostics", async () => {
    const { scripts, restore } = installScriptInterceptor();
    try {
      render(
        <AdsterraNativeBanner enabled={true} scriptUrl={URL} containerId={CID} />,
      );
      expect(scripts).toHaveLength(1);

      // No onload / onerror fires. Advance timers past the 8s guard.
      act(() => {
        vi.advanceTimersByTime(8500);
      });

      const errCard = await screen.findByTestId("play-adsterra-error");
      expect(errCard.getAttribute("data-adsterra-failure-kind")).toBe("timeout");
      const kind = screen.getByTestId("play-adsterra-diag-kind").textContent ?? "";
      expect(kind).toMatch(/timeout/i);
    } finally {
      restore();
    }
  });
});
