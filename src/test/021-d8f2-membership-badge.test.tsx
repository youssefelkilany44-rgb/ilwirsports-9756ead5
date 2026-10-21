// D8-F2 — the membership badge must not call a cancelled plan "Active".
// Entitlement is deliberately unchanged: get_active_membership_tier ranks a
// cancelled row that is still inside its paid period above a lower active row,
// so a user who cancelled Elite keeps Elite until period_end. Only the LABEL
// was wrong. These tests cover the label only.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";

const useMembershipMock = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/use-membership", () => ({ useMembership: useMembershipMock }));
vi.mock("@/lib/feature-flags", () => ({
  useFeatureFlag: () => ({ enabled: true }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, ...props }: { children: React.ReactNode; to?: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

import { MembershipProfileCard } from "@/components/membership/MembershipEntry";

function fixture(over: Record<string, unknown>) {
  return {
    tier: "pro" as const,
    membershipId: "qa-membership",
    periodStart: "2026-09-01T00:00:00.000Z",
    status: null,
    periodEnd: null,
    isReady: true,
    isResolved: true,
    isError: false,
    isLoading: false,
    has: () => true,
    ...over,
  };
}

describe("D8-F2: MembershipProfileCard status label", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("an ACTIVE row renders '<Tier> · Active'", () => {
    useMembershipMock.mockReturnValue(
      fixture({ tier: "pro", status: "active", periodEnd: "2026-12-01T00:00:00.000Z" }),
    );
    render(<MembershipProfileCard />);
    expect(screen.getByText("Pro · Active")).toBeInTheDocument();
  });

  it("a CANCELLED row with a future period_end does NOT render 'Active'", () => {
    useMembershipMock.mockReturnValue(
      fixture({
        tier: "elite",
        status: "cancelled",
        periodEnd: "2026-12-31T00:00:00.000Z",
      }),
    );
    render(<MembershipProfileCard />);
    expect(screen.queryByText(/Active/)).toBeNull();
  });

  it("a CANCELLED row with a future period_end renders 'Elite · Ends <Mon D>'", () => {
    useMembershipMock.mockReturnValue(
      fixture({
        tier: "elite",
        status: "cancelled",
        periodEnd: "2026-12-31T00:00:00.000Z",
      }),
    );
    render(<MembershipProfileCard />);
    expect(screen.getByText(/^Elite · Ends \w{3} 31$/)).toBeInTheDocument();
  });

  it("a CANCELLED row with no period_end degrades to 'Cancelled', not 'Active'", () => {
    useMembershipMock.mockReturnValue(
      fixture({ tier: "elite", status: "cancelled", periodEnd: null }),
    );
    render(<MembershipProfileCard />);
    expect(screen.getByText("Elite · Cancelled")).toBeInTheDocument();
    expect(screen.queryByText(/Active/)).toBeNull();
  });

  it("a malformed period_end degrades to 'Cancelled', not 'Active'", () => {
    useMembershipMock.mockReturnValue(
      fixture({ tier: "elite", status: "cancelled", periodEnd: "not-a-date" }),
    );
    render(<MembershipProfileCard />);
    expect(screen.getByText("Elite · Cancelled")).toBeInTheDocument();
  });
});
