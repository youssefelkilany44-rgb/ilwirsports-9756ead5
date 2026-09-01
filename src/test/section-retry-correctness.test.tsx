/**
 * T031 — FR-157: a Retry button MUST NOT appear where retrying cannot help.
 *
 * A retry that re-runs the same failing read and shows the same error is a
 * misleading control. `SectionStateView` therefore renders the Retry button
 * ONLY for `reason: "failed"` — never for `"unshipped"` (no read exists to
 * re-run) and never for `"restricted"` (the viewer lacks authority; re-running
 * cannot grant it).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { SectionStateView } from "@/components/clubs/detail/SectionStateView";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/clubs/test", search: {}, hash: "", state: {} }),
}));

afterEach(() => {
  cleanup();
});

describe("FR-157 — Retry renders only where it can help", () => {
  it("renders Retry for a failed read", () => {
    const onRetry = vi.fn();
    render(
      <SectionStateView title="Rankings" state="unavailable" reason="failed" onRetry={onRetry}>
        <div />
      </SectionStateView>,
    );
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("does not render Retry for an unshipped section", () => {
    const onRetry = vi.fn();
    render(
      <SectionStateView title="History" state="unavailable" reason="unshipped" onRetry={onRetry}>
        <div />
      </SectionStateView>,
    );
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });

  it("does not render Retry for a restricted section", () => {
    const onRetry = vi.fn();
    render(
      <SectionStateView title="Crew" state="unavailable" reason="restricted" onRetry={onRetry}>
        <div />
      </SectionStateView>,
    );
    expect(screen.queryByRole("button", { name: /retry/i })).not.toBeInTheDocument();
  });

  it("renders distinct wording for each unavailable reason", () => {
    const { unmount } = render(
      <SectionStateView title="History" state="unavailable" reason="unshipped">
        <div />
      </SectionStateView>,
    );
    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
    unmount();
    cleanup();

    render(
      <SectionStateView title="Crew" state="unavailable" reason="restricted">
        <div />
      </SectionStateView>,
    );
    expect(screen.getByText(/restricted access/i)).toBeInTheDocument();
    unmount();
    cleanup();

    render(
      <SectionStateView title="Rankings" state="unavailable" reason="failed">
        <div />
      </SectionStateView>,
    );
    expect(screen.getByText(/couldn't load/i)).toBeInTheDocument();
  });
});
