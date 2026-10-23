/**
 * 022 / lane RV / T185 (FR-089) — `ReviewStaffChip` component tests.
 *
 * Proves:
 * - Chip renders nothing (`null`) when Staff Lens is off (`enabled: false`) or viewer is not staff (`isStaff: false`).
 * - Moderator with Staff Lens ON sees `Hide` and `Restore`, and does NOT see `Delete`.
 * - Admin with Staff Lens ON sees `Hide`, `Restore`, and `Delete`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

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
  moderateReviewCalls: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/hooks/use-staff-lens", () => ({
  useStaffLens: () => h.lens,
}));

vi.mock("@/lib/session-reviews.functions", () => ({
  moderateSessionReview: async (args: { data: Record<string, unknown> }) => {
    h.moderateReviewCalls.push(args.data);
    return { ok: true, aggregate: { review_count: 1, avg_stars: 5 } };
  },
  moderateArticleComment: async (args: { data: Record<string, unknown> }) => {
    h.moderateReviewCalls.push(args.data);
    return { ok: true, result: { visible_comment_count: 0 } };
  },
}));

import { ReviewStaffChip } from "@/components/reviews/ReviewStaffChip";

const REVIEW_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

afterEach(cleanup);

beforeEach(() => {
  h.moderateReviewCalls = [];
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

describe("T185 ReviewStaffChip visibility and role controls", () => {
  it("renders nothing for non-staff users or when Staff Lens is off", () => {
    // Non-staff user
    const { container: c1 } = render(createElement(ReviewStaffChip, { targetId: REVIEW_ID }));
    expect(c1.firstChild).toBeNull();
    cleanup();

    // Admin user, but Staff Lens is OFF
    h.lens = { ...h.lens, enabled: false, isStaff: true, isAdmin: true };
    const { container: c2 } = render(createElement(ReviewStaffChip, { targetId: REVIEW_ID }));
    expect(c2.firstChild).toBeNull();
  });

  it("shows Hide and Restore (but NOT Delete) for a moderator when Staff Lens is ON", () => {
    h.lens = {
      ...h.lens,
      enabled: true,
      isStaff: true,
      isModerator: true,
      isAdmin: false,
    };

    render(createElement(ReviewStaffChip, { targetId: REVIEW_ID, currentStatus: "visible" }));

    expect(screen.getByRole("button", { name: /^hide$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^restore$/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^delete$/i })).toBeNull();
  });

  it("shows Hide, Restore, and Delete for an admin when Staff Lens is ON and dispatches moderation", async () => {
    h.lens = {
      ...h.lens,
      enabled: true,
      isStaff: true,
      isModerator: false,
      isAdmin: true,
    };

    render(createElement(ReviewStaffChip, { targetId: REVIEW_ID, currentStatus: "visible" }));

    const hideBtn = screen.getByRole("button", { name: /^hide$/i });
    const restoreBtn = screen.getByRole("button", { name: /^restore$/i });
    const deleteBtn = screen.getByRole("button", { name: /^delete$/i });

    expect(hideBtn).toBeTruthy();
    expect(restoreBtn).toBeTruthy();
    expect(deleteBtn).toBeTruthy();

    const reasonInput = screen.getByLabelText(/moderation reason/i);
    fireEvent.change(reasonInput, { target: { value: "Removing spam review via lens" } });
    fireEvent.click(deleteBtn);

    await waitFor(() => expect(h.moderateReviewCalls).toHaveLength(1));
    expect(h.moderateReviewCalls[0]).toEqual({
      review_id: REVIEW_ID,
      action: "soft_delete",
      reason: "Removing spam review via lens",
    });
  });
});
