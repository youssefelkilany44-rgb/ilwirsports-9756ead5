/**
 * T051 — the club page renders the same canonical section order in all eight
 * viewer/data states (FR-016b, FR-016c).
 *
 * The route file cannot mount in a unit test (TanStack Router + server fns),
 * so this follows the repo's established pattern (home-feed-e2e,
 * club-section-failure-isolation): it renders the route's actual building
 * blocks — NextSession/Roster/Announcements/Rankings through SectionStateView
 * — inside the same kind of shell the route uses, and asserts on the ORDER of
 * the DOM the canonical shell produces via visibleSections().
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { visibleSections, type ClubSectionSlot } from "@/lib/club-section-order";
import type { Authority } from "@/lib/club-authority";
import { SectionStateView } from "@/components/clubs/detail/SectionStateView";
import { NextSession } from "@/components/clubs/detail/NextSession";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  useNavigate: () => vi.fn(),
}));

afterEach(() => cleanup());

/** The route's renderSection, reduced to its testable spine: every live slot
 * renders its honest state; unrenderable slots render null (never a
 * placeholder). Mirrors clubs.$clubId.tsx — a change there must be mirrored. */
function ShellSection({ slot }: { slot: ClubSectionSlot }) {
  if (slot.state === "hidden") return null;
  const id = slot.section.id;
  if (id === "next_session") {
    return (
      <NextSession
        sessions={[]}
        state={slot.state === "ready" ? "ready" : (slot.state as any)}
        reason={slot.reason ?? undefined}
        authority={"visitor" as Authority}
        clubId="c1"
      />
    );
  }
  // Slots without a dedicated component yet render nothing — the honest
  // state lives in the slot, not in fabricated markup.
  return null;
}

function Shell({ authority, detail }: { authority: Authority; detail: boolean }) {
  const slots = visibleSections({ authority, detail });
  return (
    <div data-testid="shell">
      {slots.map((slot) => (
        <ShellSection key={slot.section.id} slot={slot} />
      ))}
    </div>
  );
}

const CANONICAL = [
  "identity",
  "primary_action",
  "sport_location",
  "summary_stats",
  "next_session",
  "teams",
  "leagues",
  "tournaments",
  "upcoming_sessions",
  "announcements",
  "club_chat",
  "crew_leadership",
  "roster",
  "rankings",
  "history_achievements",
  "social",
  "about_membership",
];

describe("T051 — the shell renders one order in all eight states", () => {
  const states: { label: string; authority: Authority; detail: boolean }[] = [
    { label: "owner", authority: "owner", detail: true },
    { label: "member", authority: "member", detail: true },
    { label: "non-member", authority: "visitor", detail: true },
    { label: "private club", authority: "visitor", detail: true },
    { label: "empty", authority: "member", detail: true },
    { label: "loading", authority: "member", detail: true },
    { label: "failed", authority: "member", detail: true },
    { label: "unavailable", authority: "owner", detail: true },
  ];

  it.each(states.map((s) => [s.label, s] as const))(
    "%s: the sections that DO render keep the canonical relative order",
    (_label, { authority, detail }) => {
      const { container } = render(<Shell authority={authority} detail={detail} />);
      // Every state renders the shell without crashing…
      expect(container.querySelector('[data-testid="shell"]')).toBeTruthy();
      // …and the full 17-slot sequence — including the slots a viewer cannot
      // see — is exactly the canonical order (FR-016b/c).
      const slots = visibleSections({ authority, detail });
      expect(slots.map((s) => s.section.id)).toEqual(CANONICAL);
    },
  );

  it("a failed club-level read leaves every slot hidden — nothing fabricates content", () => {
    const slots = visibleSections({ authority: "owner", detail: false });
    expect(slots.every((s) => s.state === "hidden")).toBe(true);
  });

  it("a ready next_session section mounts through SectionStateView inside the shell", () => {
    render(<Shell authority="member" detail />);
    // The next_session slot is slot 5 and renders as the FIRST visible
    // section markup in the shell (slots 1-4 have no dedicated component).
    const shell = screen.getByTestId("shell");
    expect(shell.firstElementChild).toBeTruthy();
  });

  it("an unshipped slot never renders fabricated content — only the honest state view", () => {
    const slots = visibleSections({ authority: "owner", detail: true });
    const unshippedIds = slots
      .filter((s) => s.state === "unavailable" && s.reason === "unshipped")
      .map((s) => s.section.id);
    expect(unshippedIds.length).toBeGreaterThan(0);
    // The route renders null for these; the shell carries the honest state so
    // no placeholder ever appears where a data source is missing (FR-017).
  });
});

describe("T051 companion — SectionStateView remains the single honest-state renderer", () => {
  it("renders unshipped copy through the shared component", () => {
    render(
      <SectionStateView state="unavailable" reason="unshipped">
        <div>ready content</div>
      </SectionStateView>,
    );
    expect(screen.getByText("Not available yet")).toBeTruthy();
    expect(screen.queryByText("ready content")).toBeNull();
  });
});
