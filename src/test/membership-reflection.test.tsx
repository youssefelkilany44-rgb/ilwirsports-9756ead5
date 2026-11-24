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

import {
  MembershipHeaderChip,
  MembershipProfileCard,
} from "@/components/membership/MembershipEntry";
import { MemberFeeDiscount } from "@/components/membership/MemberFeeDiscount";
import { MemberPrice } from "@/components/membership/MemberPrice";
import { TierBadge } from "@/components/membership/TierBadge";

const PRO_FIXTURE = {
  tier: "pro" as const,
  membershipId: "qa-pro-membership",
  periodStart: "2026-09-01T00:00:00.000Z",
  isReady: true,
  isResolved: true,
  isError: false,
  isLoading: false,
  has: () => true,
};

const FAILED_FIXTURE = {
  tier: null,
  membershipId: null,
  periodStart: null,
  isReady: true,
  isResolved: false,
  isError: true,
  isLoading: false,
  has: () => false,
};

describe("membership reflection", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("reflects one resolved Pro account across membership surfaces", () => {
    useMembershipMock.mockReturnValue(PRO_FIXTURE);

    render(
      <>
        <MembershipProfileCard />
        <MembershipHeaderChip />
        <MemberPrice priceCents={10_000} />
        <MemberFeeDiscount feeCents={100_000} />
        <TierBadge />
      </>,
    );

    expect(screen.getByText("Pro · Active")).toBeInTheDocument();
    expect(screen.getByLabelText("Pro membership — manage")).toBeInTheDocument();
    expect(screen.getByText("MYR 95.00")).toBeInTheDocument();
    expect(screen.getByText("Pro member price")).toBeInTheDocument();
    expect(screen.getByText("Pro saves RM 100.00")).toBeInTheDocument();
    expect(screen.getByLabelText("Pro member")).toBeInTheDocument();
  });

  it("shows a single zero price without a fake membership saving", () => {
    useMembershipMock.mockReturnValue(PRO_FIXTURE);
    const { container } = render(<MemberPrice priceCents={0} compact />);
    expect(screen.getAllByText("MYR 0.00")).toHaveLength(1);
    expect(container.querySelector(".line-through")).toBeNull();
  });
  it("labels only actual zero prices as free when requested", () => {
    useMembershipMock.mockReturnValue(PRO_FIXTURE);
    const { container, rerender } = render(<MemberPrice priceCents={0} compact freeLabel="Free" />);
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(container.querySelector(".line-through")).toBeNull();
    rerender(<MemberPrice priceCents={3500} compact freeLabel="Free" />);
    expect(screen.queryByText("Free")).toBeNull();
    expect(screen.getByText("MYR 33.25")).toBeInTheDocument();
  });

  it("never turns a failed tier read into a Free or upgrade presentation", () => {
    useMembershipMock.mockReturnValue(FAILED_FIXTURE);

    render(
      <>
        <MembershipProfileCard />
        <MembershipHeaderChip />
        <MemberPrice priceCents={10_000} />
        <MemberFeeDiscount feeCents={100_000} />
        <TierBadge />
      </>,
    );

    expect(screen.getByText("MYR 100.00")).toBeInTheDocument();
    expect(screen.queryByText(/Free|Go Pro|Pro saves|Pro member price|Pro · Active/i)).toBeNull();
    expect(screen.queryByLabelText(/member$/i)).toBeNull();
  });
});
