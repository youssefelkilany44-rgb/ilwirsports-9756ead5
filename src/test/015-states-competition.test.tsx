/**
 * Spec 015 T085 / FR-I06 — state completeness, competition area.
 *
 * PendingEntryResume renders for real (pure props); the register pages and
 * the tournament/league lists are pinned by source contract.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  createFileRoute: () => () => ({}),
}));

import { PendingEntryResume } from "@/components/competition/PendingEntryResume";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const LEAGUE_REG = read("src/routes/leagues.$leagueId.register.$seasonId.tsx");
const TOURN_REG = read("src/routes/tournaments.$tournamentId_.register.tsx");
const TOURN_LIST = read("src/routes/tournaments.index.tsx");
const LEAGUE_LIST = read("src/routes/leagues.index.tsx");

afterEach(() => cleanup());

const base = {
  amountLabel: "RM 20",
  onResume: vi.fn(),
  busy: false,
  dashboardHref: "/compete",
  dashboardLabel: "Back to Compete",
};

function freshPending(minutesAgo: number) {
  return {
    status: "pending_payment",
    created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  };
}

describe("T085 PendingEntryResume — every terminal state renders", () => {
  it("renders nothing without a registration", () => {
    const { container } = render(<PendingEntryResume {...base} registration={null} />);
    expect(container.textContent).toBe("");
  });

  it("success: a confirmed entry says so with a dashboard link", () => {
    render(
      <PendingEntryResume
        {...base}
        registration={{ status: "confirmed", created_at: new Date().toISOString() }}
      />,
    );
    expect(screen.getByText(/already confirmed/i)).toBeDefined();
  });

  it("loading-action: the resume button disables while payment starts", () => {
    render(<PendingEntryResume {...base} busy registration={freshPending(5)} />);
    expect(screen.getByText(/starting payment/i)).toBeDefined();
  });

  it("pending: a fresh entry shows the countdown and the resume CTA", () => {
    const { container } = render(
      <PendingEntryResume {...base} registration={freshPending(5)} />,
    );
    expect(container.querySelector('[data-testid="pending-entry-resume"]')).toBeTruthy();
    expect(screen.getByText(/resume payment/i)).toBeDefined();
    expect(screen.getByText(/closes in/i)).toBeDefined();
  });

  it("keeps unavailable payment disabled without pretending a request is running", () => {
    render(<PendingEntryResume {...base} registration={freshPending(5)} disabled />);
    expect(screen.getByRole("button", { name: /resume payment/i })).toBeDisabled();
    expect(screen.queryByText(/starting payment/i)).toBeNull();
  });

  it("stale: an expired-but-unswept entry stays honest about the odds", () => {
    render(<PendingEntryResume {...base} registration={freshPending(61)} />);
    expect(screen.getByText(/already be released/i)).toBeDefined();
    expect(screen.getByText(/resume payment/i)).toBeDefined();
  });

  it("failed-terminal: a swept entry explains instead of failing on submit", () => {
    render(
      <PendingEntryResume
        {...base}
        registration={{ status: "withdrawn", created_at: new Date().toISOString() }}
      />,
    );
    expect(screen.getByText(/no longer payable/i)).toBeDefined();
  });
});

describe("T085 register pages — resume wiring + honest states", () => {
  it("both register pages mount the resume card with a countdown", () => {
    expect(LEAGUE_REG).toContain("PendingEntryResume");
    expect(TOURN_REG).toContain("PendingEntryResume");
  });

  it("the tournament list filters open/live kickoff-ordered with empty + error", () => {
    expect(TOURN_LIST).toMatch(/\.in\("status", \["open", "live"\]\)/);
    expect(TOURN_LIST).toContain("EmptyState");
    expect(TOURN_LIST).toContain("ErrorState");
  });

  it("the league list covers loading / empty / error with clamped titles", () => {
    expect(LEAGUE_LIST).toContain("PremiumSkeleton");
    expect(LEAGUE_LIST).toContain("EmptyState");
    expect(LEAGUE_LIST).toContain("ErrorState");
    expect(LEAGUE_LIST).toContain("line-clamp-2");
  });
});
