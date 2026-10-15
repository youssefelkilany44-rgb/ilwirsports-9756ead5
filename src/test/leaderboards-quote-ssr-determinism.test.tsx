/**
 * PHD5-001 regression guard — /leaderboards SSR hydration mismatch (#418).
 *
 * Live symptom: React error #418 (text-content mismatch) on /leaderboards at
 * 375px and 1280px, present for guests. Root cause: IlwirQuoteStrip seeded its
 * quote with `Math.random()` during render, so the server HTML text and the
 * first client render text disagreed on every load.
 *
 * Doctrine: this test deliberately does NOT mock `pickIlwirQuote`. Mocking it to
 * a constant is exactly what masked the defect in
 * `leaderboards-period-override.test.tsx` (line 96). The guard must exercise the
 * real deterministic picker so a non-deterministic seed cannot silently return.
 */
import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { act, cleanup, render } from "@testing-library/react";
import React from "react";

// The merged tree pulls server-function modules into this graph; stub the
// chainable builders so the module loads (mirrors the sibling test file).
vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    validator: () => chain,
    inputValidator: () => chain,
    handler: (fn: unknown) => fn,
    server: () => chain,
    client: () => chain,
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createServerFn: () => chain,
    createMiddleware: () => chain,
  };
});
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: (path: string) => (options: unknown) => ({ path, options }),
  Link: ({ children, ...props }: { children: React.ReactNode }) => <a {...props}>{children}</a>,
}));
vi.mock("@/hooks/use-motion-preference", () => ({
  useMotionPreference: () => ({ reduced: false }),
}));

// NOTE: intentionally NOT mocking "@/lib/ilwir-quotes".

import { IlwirQuoteStrip } from "@/routes/leaderboards";
import { ILWIR_QUOTES } from "@/lib/ilwir-quotes";

/** Extract the rendered quote text from a container, ignoring the two quote marks. */
function quoteTextFrom(container: HTMLElement): string {
  const node = container.querySelector('p[aria-label="ILWIR quote"]');
  if (!node) throw new Error("quote strip not found");
  return (node.textContent ?? "").replace(/["\u201C\u201D]/g, "").trim();
}

describe("PHD5-001 — /leaderboards quote strip SSR determinism", () => {
  it("renders identical quote text on the server and on first client render", () => {
    const serverHtml = renderToString(<IlwirQuoteStrip />);
    expect(serverHtml).toMatch(/ILWIR quote/);

    const { container } = render(<IlwirQuoteStrip />);
    const clientText = quoteTextFrom(container as HTMLElement);
    cleanup();

    // Pull the server text from the serialized markup the same way.
    const serverWrap = document.createElement("div");
    serverWrap.innerHTML = serverHtml;
    const serverText = quoteTextFrom(serverWrap);

    expect(serverText.length).toBeGreaterThan(0);
    expect(clientText).toBe(serverText);
  });

  it("does not depend on Math.random() during render", () => {
    const randomSpy = vi.spyOn(Math, "random");
    const serverHtml = renderToString(<IlwirQuoteStrip />);
    const client = render(<IlwirQuoteStrip />);
    client.unmount();
    cleanup();

    expect(randomSpy).not.toHaveBeenCalled();

    // Deterministic across repeated server renders (no per-render seed).
    const again = renderToString(<IlwirQuoteStrip />);
    expect(again).toBe(serverHtml);

    randomSpy.mockRestore();
  });

  it("always emits a quote that exists in the canonical pool", () => {
    const serverHtml = renderToString(<IlwirQuoteStrip />);
    const wrap = document.createElement("div");
    wrap.innerHTML = serverHtml;
    const text = quoteTextFrom(wrap);
    expect(ILWIR_QUOTES).toContain(text);
  });

  it("post-mount rotation (if any) still lands on a real pool quote", () => {
    const { container } = render(<IlwirQuoteStrip />);
    act(() => {
      // allow any deferred effect to settle
    });
    const text = quoteTextFrom(container as HTMLElement);
    expect(ILWIR_QUOTES).toContain(text);
    cleanup();
  });
});
