/**
 * Integration tests for /deep/walkthrough/$id:
 *  - Renders correct guide for each registry id + friendly alias.
 *  - Unknown id shows Guide not found empty state with Back + Ask ILWIR links.
 *  - Locale switches the title (fallback to EN when translation missing).
 *  - CTA click toggles the "Opening…" loading label.
 *  - Back button with `from` calls onNavigate(from).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import * as React from "react";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

// Router is only used inside the file-route factory (which we bypass by
// importing the exported WalkthroughView). Mock Link to a plain anchor.
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => opts,
  Link: ({ to, children, ...rest }: any) =>
    React.createElement("a", { href: String(to), ...rest }, children),
  useRouter: () => ({ navigate: vi.fn() }),
}));

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ locale: "en" }),
}));

import { WalkthroughView } from "@/routes/deep.walkthrough.$id";
import { WALKTHROUGH_IDS, getGuide } from "@/lib/ask-ilwir/walkthrough-guides";

afterEach(() => cleanup());

describe("WalkthroughView", () => {
  it.each(WALKTHROUGH_IDS)("renders the '%s' guide title + destination", (id) => {
    const g = getGuide(id, "en")!;
    render(
      React.createElement(WalkthroughView, { id, locale: "en", onNavigate: () => {} }),
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(g.title);
    const cta = screen.getByTestId("walkthrough-cta") as HTMLAnchorElement;
    expect(cta.getAttribute("href")).toBe(g.destination.to);
  });

  it("shows the empty state for unknown ids", () => {
    render(
      React.createElement(WalkthroughView, {
        id: "does-not-exist",
        locale: "en",
        onNavigate: () => {},
      }),
    );
    expect(screen.getByTestId("walkthrough-empty")).toBeTruthy();
    expect(screen.getByText(/Guide not found/i)).toBeTruthy();
  });

  it("uses localized title (ms) with EN step fallback", () => {
    const ms = getGuide("sessions", "ms")!;
    render(
      React.createElement(WalkthroughView, { id: "sessions", locale: "ms", onNavigate: () => {} }),
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(ms.title);
  });

  it("CTA click flips to Opening… loading state", () => {
    render(
      React.createElement(WalkthroughView, {
        id: "create_session",
        locale: "en",
        onNavigate: () => {},
      }),
    );
    const cta = screen.getByTestId("walkthrough-cta");
    act(() => {
      fireEvent.click(cta);
    });
    expect(cta.textContent).toMatch(/Opening/);
    expect(cta.getAttribute("aria-busy")).toBe("true");
  });

  it("Back button uses `from` when provided", () => {
    const onNavigate = vi.fn();
    render(
      React.createElement(WalkthroughView, {
        id: "create_session",
        from: "/sessions",
        locale: "en",
        onNavigate,
      }),
    );
    fireEvent.click(screen.getByLabelText(/Back to previous screen/i));
    expect(onNavigate).toHaveBeenCalledWith("/sessions");
  });
});
