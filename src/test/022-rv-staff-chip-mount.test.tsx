/**
 * 022 / lane RV / Phase C W3a — T185 ReviewStaffChip is mounted on the review render sites.
 *
 * Proves, on the session review list and the recap reviews block:
 * - a player or a signed-out viewer sees reviews but no moderation chip;
 * - a moderator with Staff Lens ON sees Hide and Restore, and no Delete;
 * - an admin with Staff Lens ON also sees Delete.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactElement } from "react";

const h = vi.hoisted(() => ({
  lens: {
    enabled: false,
    isStaff: false,
    isAdmin: false,
    isModerator: false,
    killSwitchEnabled: true,
    permissions: {},
    actionsToday: 0,
    toggle: () => {},
    setEnabled: () => {},
    loading: false,
  },
}));

vi.mock("@/hooks/use-staff-lens", () => ({
  useStaffLens: () => h.lens,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/session-reviews.functions", () => ({
  listPublicSessionReviews: async () => ({
    reviews: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        stars: 4,
        tags: [],
        review_text: "Good tempo.",
        created_at: "2026-10-20T10:00:00.000Z",
        reviewer_kind: "verified",
        verified_attendance: true,
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        stars: 5,
        tags: [],
        review_text: "Great venue.",
        created_at: "2026-10-20T11:00:00.000Z",
        reviewer_kind: "verified",
        verified_attendance: true,
      },
    ],
    aggregateRating: { reviewCount: 2, ratingValue: 4.5 },
  }),
  moderateSessionReview: async () => ({ ok: true, aggregate: null }),
  moderateArticleComment: async () => ({ ok: true, result: null }),
}));

import { SessionReviewList } from "@/components/reviews/SessionReviewList";
import { RecapReviewsBlock } from "@/components/reviews/RecapReviewsBlock";

const SESSION_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const RECAP_REVIEWS = [
  { id: "11111111-1111-4111-8111-111111111111", stars: 4, review_text: "Good tempo.", created_at: "2026-10-20T10:00:00.000Z" },
  { id: "22222222-2222-4222-8222-222222222222", stars: 5, review_text: "Great venue.", created_at: "2026-10-20T11:00:00.000Z" },
];

function withClient(node: ReactElement): ReactElement {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(QueryClientProvider, { client }, node);
}

beforeEach(() => {
  h.lens = {
    enabled: false,
    isStaff: false,
    isAdmin: false,
    isModerator: false,
    killSwitchEnabled: true,
    permissions: {},
    actionsToday: 0,
    toggle: () => {},
    setEnabled: () => {},
    loading: false,
  };
});

afterEach(() => {
  cleanup();
});

describe("T185 staff chip mount on the session review list", () => {
  it("renders the reviews but no moderation chip for a player with the lens off", async () => {
    render(withClient(createElement(SessionReviewList, { sessionId: SESSION_ID })));

    expect(await screen.findByText("Good tempo.")).toBeTruthy();
    expect(screen.queryAllByTestId("review-staff-chip")).toHaveLength(0);
  });

  it("gives every review a moderator chip with Hide and Restore but no Delete", async () => {
    h.lens = { ...h.lens, enabled: true, isStaff: true, isModerator: true, isAdmin: false };
    render(withClient(createElement(SessionReviewList, { sessionId: SESSION_ID })));

    await screen.findByText("Good tempo.");
    const chips = screen.getAllByTestId("review-staff-chip");
    expect(chips).toHaveLength(2);
    for (const chip of chips) {
      expect(within(chip).getByRole("button", { name: /^hide$/i })).toBeTruthy();
      expect(within(chip).getByRole("button", { name: /^restore$/i })).toBeTruthy();
      expect(within(chip).queryByRole("button", { name: /^delete$/i })).toBeNull();
    }
  });

  it("adds Delete for an admin with the lens on", async () => {
    h.lens = { ...h.lens, enabled: true, isStaff: true, isAdmin: true, isModerator: false };
    render(withClient(createElement(SessionReviewList, { sessionId: SESSION_ID })));

    await screen.findByText("Good tempo.");
    const chip = screen.getAllByTestId("review-staff-chip")[0];
    expect(within(chip).getByRole("button", { name: /^delete$/i })).toBeTruthy();
  });
});

describe("T185 staff chip mount on the recap reviews block", () => {
  it("shows no chip to a non-staff visitor, and the verified rating beside the reviews", () => {
    render(
      createElement(RecapReviewsBlock, {
        reviews: RECAP_REVIEWS,
        rating: { reviewCount: 2, ratingValue: 4.5 },
      }),
    );

    expect(screen.getByText("Great venue.")).toBeTruthy();
    expect(screen.getByTestId("recap-rating")).toHaveTextContent("4.5 out of 5 from 2 verified reviews");
    expect(screen.queryAllByTestId("review-staff-chip")).toHaveLength(0);
  });

  it("gives a moderator a chip on each recap review", () => {
    h.lens = { ...h.lens, enabled: true, isStaff: true, isModerator: true };
    render(
      createElement(RecapReviewsBlock, {
        reviews: RECAP_REVIEWS,
        rating: null,
      }),
    );

    expect(screen.getAllByTestId("review-staff-chip")).toHaveLength(2);
    expect(screen.queryByTestId("recap-rating")).toBeNull();
  });
});
