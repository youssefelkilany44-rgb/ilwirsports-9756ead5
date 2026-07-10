/**
 * A11y coverage for /deep/walkthrough/$id CTA + empty/error states:
 *  - CTA exposes aria-busy=false initially, flips to true on click, and
 *    stays keyboard-reachable throughout.
 *  - Empty state advertises role=status + aria-live=polite and Back button
 *    is Enter-activatable.
 *  - Timeout banner is a role=alert / aria-live=assertive region.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import * as React from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => opts,
  Link: ({ to, children, ...rest }: any) =>
    React.createElement("a", { href: String(to), ...rest }, children),
  useRouter: () => ({ navigate: vi.fn() }),
}));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ locale: "en" }) }));

import { WalkthroughView } from "@/routes/deep.walkthrough.$id";
import {
  __setWalkthroughTelemetrySink,
  LOADING_TIMEOUT_MS,
} from "@/lib/ask-ilwir/walkthrough-telemetry";

afterEach(() => {
  cleanup();
  __setWalkthroughTelemetrySink(null);
  vi.useRealTimers();
});

describe("WalkthroughView a11y", () => {
  it("CTA starts with aria-busy=false and flips to true on click", () => {
    render(
      React.createElement(WalkthroughView, {
        id: "create_session",
        locale: "en",
        onNavigate: () => {},
      }),
    );
    const cta = screen.getByTestId("walkthrough-cta");
    expect(cta.getAttribute("aria-busy")).toBe("false");
    expect(cta.getAttribute("aria-live")).toBe("polite");
    act(() => {
      fireEvent.click(cta);
    });
    expect(cta.getAttribute("aria-busy")).toBe("true");
  });

  it("empty state announces via role=status + aria-live=polite", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(
      React.createElement(WalkthroughView, {
        id: "does-not-exist",
        from: "/sessions",
        locale: "en",
        onNavigate,
      }),
    );
    const empty = screen.getByTestId("walkthrough-empty");
    expect(empty.getAttribute("role")).toBe("status");
    expect(empty.getAttribute("aria-live")).toBe("polite");
    // Back button is keyboard reachable and Enter-activatable.
    await user.tab();
    const back = screen.getByRole("button", { name: /back/i });
    expect(back).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onNavigate).toHaveBeenCalledWith("/sessions");
  });

  it("renders a role=alert timeout banner after LOADING_TIMEOUT_MS", () => {
    vi.useFakeTimers();
    render(
      React.createElement(WalkthroughView, {
        id: "create_session",
        locale: "en",
        onNavigate: () => {},
      }),
    );
    fireEvent.click(screen.getByTestId("walkthrough-cta"));
    act(() => {
      vi.advanceTimersByTime(LOADING_TIMEOUT_MS + 10);
    });
    const banner = screen.getByTestId("walkthrough-cta-timeout");
    expect(banner.getAttribute("role")).toBe("alert");
    expect(banner.getAttribute("aria-live")).toBe("assertive");
  });
});

describe("WalkthroughView telemetry", () => {
  it("emits unknown_target for ids not in the registry", () => {
    const events: string[] = [];
    __setWalkthroughTelemetrySink((p) => events.push(p.event));
    render(
      React.createElement(WalkthroughView, {
        id: "nope",
        locale: "en",
        onNavigate: () => {},
      }),
    );
    expect(events).toContain("unknown_target");
  });

  it("emits cta_click then cta_timeout then cta_retry on the next click", () => {
    vi.useFakeTimers();
    const events: string[] = [];
    __setWalkthroughTelemetrySink((p) => events.push(p.event));
    render(
      React.createElement(WalkthroughView, {
        id: "create_session",
        locale: "en",
        onNavigate: () => {},
      }),
    );
    const cta = screen.getByTestId("walkthrough-cta");
    fireEvent.click(cta);
    act(() => {
      vi.advanceTimersByTime(LOADING_TIMEOUT_MS + 10);
    });
    fireEvent.click(cta);
    expect(events.filter((e) => e === "cta_click").length).toBe(1);
    expect(events.filter((e) => e === "cta_timeout").length).toBe(1);
    expect(events.filter((e) => e === "cta_retry").length).toBe(1);
  });
});
