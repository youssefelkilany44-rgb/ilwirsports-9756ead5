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
import { render, screen, cleanup } from "@testing-library/react";

// Router mock — read from a mutable var so we can flip the path per test.
let mockPath = "/";
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: any) =>
    select ? select({ location: { pathname: mockPath } }) : mockPath,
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
    "/sessions/abc123/arena",
    "/sessions/abc123/qr",
    "/sessions/abc123/scan",
    "/match/xyz/scan-audit",
    "/staff/arena",
    "/staff/arena/live",
  ])("hides on %s", (p) => {
    expect(shouldHide(p)).toBe(true);
  });

  it.each(["/", "/sessions", "/sessions/abc123", "/profile", "/clubs"])(
    "shows on %s",
    (p) => {
      expect(shouldHide(p)).toBe(false);
    },
  );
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

  function Boom(): React.ReactElement {
    throw new Error("kaboom");
  }

  it("catches child errors and renders actionable recovery UI", () => {
    // Suppress React's error boundary console noise.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    // Render the boundary directly by re-importing the file's inner class
    // is not exported; instead use the public FloatingAskPill wrapper by
    // injecting a throwing child via a small local wrapper.
    // We can't easily inject; verify the fallback UI paths on the exposed
    // boundary via a targeted mount:
    const { AskPillBoundaryForTest } = require("./_helpers/ask-pill-boundary-shim");
    render(
      <AskPillBoundaryForTest>
        <Boom />
      </AskPillBoundaryForTest>,
    );
    const status = screen.getByTestId("ask-pill-offline");
    expect(status).toHaveTextContent(/offline/i);
    expect(status).toHaveTextContent(/Refresh this page/i);
    expect(status).toHaveTextContent(/mic permissions/i);
    expect(status).toHaveTextContent(/Type your question/i);
    expect(screen.getByRole("button", { name: /refresh/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /dismiss/i })).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe("FloatingAskPill — SSR safety", () => {
  it("renders to string on the server without touching window/document/Speech*", async () => {
    // Simulate SSR: temporarily unset browser globals during renderToString.
    const origWindow = globalThis.window;
    const origDocument = globalThis.document;
    // @ts-expect-error force-delete for SSR simulation
    delete (globalThis as any).window;
    // @ts-expect-error force-delete for SSR simulation
    delete (globalThis as any).document;
    try {
      const { renderToString } = await import("react-dom/server");
      const html = renderToString(<FloatingAskPill />);
      // useHydrated() is false on SSR → the inner returns null; boundary
      // wraps nothing → empty string.
      expect(html).toBe("");
    } finally {
      (globalThis as any).window = origWindow;
      (globalThis as any).document = origDocument;
    }
  });
});
