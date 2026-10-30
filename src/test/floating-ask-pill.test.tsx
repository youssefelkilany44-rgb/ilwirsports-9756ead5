/**
 * Unit + SSR tests for FloatingAskPill:
 *   - Visible on player-facing routes
 *   - Auto-hidden on /admin, /auth, /onboarding, /checkout, arena, qr, scan
 *   - Structured telemetry event dispatched via window CustomEvent
 *   - Enhanced offline badge shows recovery actions
 *   - SSR render never touches window/document/Speech* APIs
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as React from "react";
import { LocaleStoreProvider } from "@/lib/i18n";
import { render, screen, cleanup } from "@testing-library/react";

// Router mock — read from a mutable var so we can flip the path per test.
let mockPath = "/";
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: any) => {
    if (mockPath === "__throw__") throw new Error("kaboom");
    return select ? select({ location: { pathname: mockPath } }) : mockPath;
  },
}));

import {
  FloatingAskPill,
  __askPillInternals,
  logCompanion,
} from "@/components/ask-ilwir/FloatingAskPill";

const { shouldHide } = __askPillInternals;

describe("FloatingAskPill — auto-hide route guards", () => {
  it.each([
    "/admin",
    "/admin/store",
    "/auth",
    "/auth/callback",
    "/onboarding",
    "/onboarding/step-2",
    "/checkout",
    "/checkout/review",
    "/store",
    "/product/ilwir-obsidian-energy",
    "/sessions/abc123/arena",
    "/sessions/abc123/qr",
    "/sessions/abc123/scan",
    "/match/xyz/scan-audit",
    "/staff/arena",
    "/staff/arena/live",
  ])("hides on %s", (p) => {
    expect(shouldHide(p)).toBe(true);
  });

  it.each(["/", "/sessions", "/sessions/abc123", "/profile", "/clubs"])("shows on %s", (p) => {
    expect(shouldHide(p)).toBe(false);
  });
});

describe("FloatingAskPill — rendering", () => {
  beforeEach(() => {
    mockPath = "/";
  });
  afterEach(cleanup);

  it("renders the entry pill on player-facing routes after hydration", async () => {
    render(<FloatingAskPill />);
    // useHydrated flips true in useEffect → wait a tick.
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByRole("button", { name: /ask ilwir/i })).toBeInTheDocument();
  });

  it("renders nothing on hidden routes", async () => {
    mockPath = "/admin/store";
    const { container } = render(<FloatingAskPill />);
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector("button")).toBeNull();
  });
});

describe("FloatingAskPill — telemetry", () => {
  afterEach(cleanup);

  it("dispatches ilwir:companion-telemetry with route + sessionState", () => {
    const events: any[] = [];
    const handler = (e: Event) => events.push((e as CustomEvent).detail);
    window.addEventListener("ilwir:companion-telemetry", handler);
    logCompanion("test_event", { foo: "bar" });
    window.removeEventListener("ilwir:companion-telemetry", handler);

    expect(events).toHaveLength(1);
    expect(events[0].event).toBe("test_event");
    expect(events[0].details).toEqual({ foo: "bar" });
    expect(typeof events[0].route).toBe("string");
    expect(["hydrating", "ready"]).toContain(events[0].sessionState);
  });
});

describe("FloatingAskPill — offline badge recovery actions", () => {
  afterEach(cleanup);

  it("catches child errors and renders actionable recovery UI", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockPath = "__throw__";
    try {
      render(<FloatingAskPill />);
      const status = screen.getByTestId("ask-pill-offline");
      expect(status).toHaveTextContent(/offline/i);
      expect(status).toHaveTextContent(/Refresh this page/i);
      expect(status).toHaveTextContent(/mic permissions/i);
      expect(status).toHaveTextContent(/Type your question/i);
      expect(screen.getByRole("button", { name: /refresh/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /dismiss/i })).toBeInTheDocument();
    } finally {
      mockPath = "/";
      spy.mockRestore();
    }
  });

  it("Refresh button calls window.location.reload()", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.fn();
    const orig = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...orig, reload },
    });
    mockPath = "__throw__";
    try {
      render(<FloatingAskPill />);
      const { fireEvent } = await import("@testing-library/react");
      fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: orig });
      mockPath = "/";
      spy.mockRestore();
    }
  });

  it("Dismiss button hides the offline badge (text-fallback path)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockPath = "__throw__";
    try {
      render(<FloatingAskPill />);
      expect(screen.getByTestId("ask-pill-offline")).toBeInTheDocument();
      // Stop the router mock from re-throwing so Dismiss can clear the boundary.
      mockPath = "/";
      const { fireEvent } = await import("@testing-library/react");
      fireEvent.click(screen.getByRole("button", { name: /dismiss/i }));
      expect(screen.queryByTestId("ask-pill-offline")).toBeNull();
    } finally {
      mockPath = "/";
      spy.mockRestore();
    }
  });

  it("lists all three recovery actions (refresh, mic permissions, text fallback)", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockPath = "__throw__";
    try {
      render(<FloatingAskPill />);
      const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
      expect(items.some((t) => /refresh this page/i.test(t))).toBe(true);
      expect(items.some((t) => /mic permissions/i.test(t))).toBe(true);
      expect(items.some((t) => /type your question/i.test(t))).toBe(true);
    } finally {
      mockPath = "/";
      spy.mockRestore();
    }
  });
});

describe("FloatingAskPill — SSR safety", () => {
  it("renders to string on the server without touching window/document/Speech*", async () => {
    // Simulate SSR: temporarily unset browser globals during renderToString.
    const g = globalThis as any;
    const origWindow = g.window;
    const origDocument = g.document;
    delete g.window;
    delete g.document;
    try {
      const { renderToString } = await import("react-dom/server");
      // The real server tree always mounts the request-owned locale provider
      // (021 FR-001); renderToString has no RTL wrapper to supply it, so mount
      // it explicitly or `useI18n` throws before the SSR branch can return null.
      const html = renderToString(
        <LocaleStoreProvider initial="en">
          <FloatingAskPill />
        </LocaleStoreProvider>,
      );
      // useHydrated() is false on SSR → the inner returns null; boundary
      // wraps nothing → empty string.
      expect(html).toBe("");
    } finally {
      g.window = origWindow;
      g.document = origDocument;
    }
  });
});
