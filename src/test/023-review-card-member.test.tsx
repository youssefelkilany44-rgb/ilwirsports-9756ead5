/**
 * 023 — SessionReviewCard for a member reviewer (joined, not QR-scanned) and for a claimed player.
 * A member is never promised XP. The verified check-in copy is unchanged.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";

vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) =>
        actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});

const storyFn = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/session-article/session-article.functions", () => ({
  getSessionStoryLink: storyFn,
}));

import { SessionReviewCard } from "@/components/sessions/SessionReviewCard";

const SESSION_ID = "11111111-2222-4333-8444-555555555555";

function renderCard(props: Partial<ComponentProps<typeof SessionReviewCard>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <SessionReviewCard
        sessionId={SESSION_ID}
        sessionTitle="Sunday Football"
        sessionSlug="sunday-football-abc"
        ended
        isHost={false}
        hasVerifiedCheckIn={false}
        alreadyReviewed={false}
        {...props}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  storyFn.mockReset();
  storyFn.mockResolvedValue({ article_url: null, article_status: "none" });
});

afterEach(() => {
  cleanup();
});

describe("SessionReviewCard for a member reviewer", () => {
  it("names the member path and does not show the verified check-in XP label", () => {
    renderCard({ reviewKind: "member" });

    expect(screen.getByText("You played this session. Leave your review.")).toBeInTheDocument();
    expect(screen.queryByText("Review and earn +10 XP")).not.toBeInTheDocument();
    expect(screen.queryByText(/\+10 XP/)).not.toBeInTheDocument();
  });

  it("states honestly that the review counts as played and earns attendance XP once it passes the check", () => {
    renderCard({ reviewKind: "member" });

    const note = screen.getByTestId("review-member-note");
    expect(note).toHaveTextContent("You did not scan in.");
    expect(note).toHaveTextContent("Your review is held for a quick check");
    expect(note).toHaveTextContent("it marks you as played for the host");
    expect(note).toHaveTextContent("earns your attendance XP");
    expect(note).toHaveTextContent("paid sessions: once your payment is approved");
    // It never says the review earns no XP, and never claims the QR verified badge.
    expect(note.textContent).not.toMatch(/does not earn XP/i);
  });

  it("does not show the member note to the host", () => {
    renderCard({ reviewKind: "member", isHost: true });

    expect(screen.queryByTestId("review-member-note")).not.toBeInTheDocument();
  });

  it("does not show the member note once the player has reviewed", () => {
    renderCard({ reviewKind: "member", alreadyReviewed: true, claimedAttendance: true });

    expect(screen.queryByTestId("review-member-note")).not.toBeInTheDocument();
    expect(screen.getByText("Thanks. Your review is in.")).toBeInTheDocument();
  });

  it("shows the claimed state once the review has marked the player as played", () => {
    renderCard({ reviewKind: null, alreadyReviewed: true, claimedAttendance: true });

    expect(screen.getByTestId("review-claimed")).toHaveTextContent(
      "Marked as played (from your review)",
    );
  });
});

describe("SessionReviewCard: no claim copy for verified or other viewers", () => {
  it("keeps the verified check-in promise and shows no member note or claimed line", () => {
    renderCard({ reviewKind: "verified", hasVerifiedCheckIn: true });

    expect(screen.getByText("Review and earn +10 XP")).toBeInTheDocument();
    expect(screen.queryByTestId("review-member-note")).not.toBeInTheDocument();
    expect(screen.queryByTestId("review-claimed")).not.toBeInTheDocument();
  });

  it("shows no claimed line to a viewer without a claim", () => {
    renderCard({ reviewKind: null, claimedAttendance: false });

    expect(screen.queryByTestId("review-claimed")).not.toBeInTheDocument();
    expect(screen.getByText("Leave a review")).toBeInTheDocument();
  });

  it("does not let a member label leak into the host view", async () => {
    renderCard({ isHost: true, reviewKind: "member" });

    await waitFor(() => expect(storyFn).toHaveBeenCalled());
    expect(
      screen.queryByText("You played this session. Leave your review."),
    ).not.toBeInTheDocument();
  });
});
