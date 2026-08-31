/**
 * SC-005, SC-006, FR-019, FR-020, FR-021.
 * Asserting that one failed section leaves sibling sections ready,
 * and that a failed read never renders as a zero count or empty list.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextSession } from "@/components/clubs/detail/NextSession";
import { Roster } from "@/components/clubs/detail/Roster";
import { SectionStateView } from "@/components/clubs/detail/SectionStateView";
import { toSection, sectionState, sectionReason } from "@/lib/club-sections";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/clubs/test", search: {}, hash: "", state: {} }),
}));

afterEach(() => {
  cleanup();
});

describe("US2 — Club section failure isolation & honest states", () => {
  it("toSection correctly parses failed vs empty vs ready vs unshipped", () => {
    // 1. Genuine rejection (e.g. 42501 RLS)
    const failedRes = toSection({ data: null, error: { code: "42501", message: "permission denied" } });
    expect(failedRes.state).toBe("unavailable");
    expect(failedRes.reason).toBe("failed");

    // 2. Unshipped migration (42703 column undefined)
    const unshippedRes = toSection({ data: null, error: { code: "42703", message: "column does not exist" } });
    expect(unshippedRes.state).toBe("unavailable");
    expect(unshippedRes.reason).toBe("unshipped");

    // 3. Truly empty
    const emptyRes = toSection({ data: [], error: null });
    expect(emptyRes.state).toBe("empty");
    expect(emptyRes.data).toEqual([]);

    // 4. Ready with data
    const readyRes = toSection({ data: [{ id: "1" }], error: null });
    expect(readyRes.state).toBe("ready");
    expect(readyRes.data).toHaveLength(1);
  });

  it("NextSession in unavailable state renders couldn't load with retry and no zero count", () => {
    const onRetry = vi.fn();
    render(
      <NextSession
        sessions={[]}
        state="unavailable"
        reason="failed"
        authority="owner"
        clubId="club-123"
        onRetry={onRetry}
      />
    );

    // Must show failure notice, never "0 sessions" or empty state
    expect(screen.getByText(/couldn't load upcoming sessions/i)).toBeInTheDocument();
    expect(screen.queryByText(/no upcoming sessions/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/0 upcoming/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("NextSession in empty state renders empty state and action, distinct from failure", () => {
    render(
      <NextSession
        sessions={[]}
        state="empty"
        authority="owner"
        clubId="club-123"
      />
    );

    expect(screen.getByText(/no upcoming sessions/i)).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load/i)).not.toBeInTheDocument();
    expect(screen.getByText(/schedule a session/i)).toBeInTheDocument();
  });

  it("SectionStateView in unshipped state renders 'Not available yet' without failure alert", () => {
    render(
      <SectionStateView
        title="Teams"
        state="unavailable"
        reason="unshipped"
      >
        <div>Content</div>
      </SectionStateView>
    );

    expect(screen.getByText(/not available yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/couldn't load/i)).not.toBeInTheDocument();
  });

  it("Roster in ready state renders members alongside an isolated failed section", () => {
    render(
      <div>
        <NextSession
          sessions={[]}
          state="unavailable"
          reason="failed"
          authority="member"
          clubId="club-123"
        />
        <Roster
          clubId="club-123"
          members={[
            {
              user_id: "u1",
              role: "captain",
              profiles: { display_name: "Captain Alex", avatar_url: null },
            },
          ]}
          memberCount={1}
          state="ready"
          authority="member"
        />
      </div>
    );

    // NextSession is failed
    expect(screen.getByText(/couldn't load upcoming sessions/i)).toBeInTheDocument();
    // Roster is ready and visible
    expect(screen.getByText("Captain Alex")).toBeInTheDocument();
  });
});
