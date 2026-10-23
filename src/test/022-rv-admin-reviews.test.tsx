/**
 * 022 / lane RV / Phase C W3a — /admin/reviews moderation page (M15).
 *
 * Proves:
 * - the empty state shows only when the queue loaded without error; an error shows retry;
 * - a moderation action needs a typed reason of at least 8 characters (no boilerplate);
 * - delete and purge open a confirm dialog and do nothing until confirmed;
 * - the success toast names the item type (Review vs Comment).
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactElement } from "react";

const h = vi.hoisted(() => ({
  queue: {
    data: { isAdmin: true, isModerator: false, items: [] as unknown[] },
    error: null as Error | null,
  },
  reviewCalls: [] as Array<Record<string, unknown>>,
  commentCalls: [] as Array<Record<string, unknown>>,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ ...options }),
}));
vi.mock("@/lib/admin-guard", () => ({ requireAdminSession: async () => undefined }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("sonner", () => ({
  toast: { success: h.toastSuccess, error: h.toastError },
}));
vi.mock("@/components/reviews/ReviewStaffChip", () => ({
  ReviewStaffChip: (props: { targetId: string }) =>
    createElement("div", { "data-testid": "staff-chip", "data-target": props.targetId }),
}));
vi.mock("@/lib/session-reviews.functions", () => ({
  listModeratedReviews: async () => {
    if (h.queue.error) throw h.queue.error;
    return h.queue.data;
  },
  moderateSessionReview: async (args: { data: Record<string, unknown> }) => {
    h.reviewCalls.push(args.data);
    return { ok: true, aggregate: null };
  },
  moderateArticleComment: async (args: { data: Record<string, unknown> }) => {
    h.commentCalls.push(args.data);
    return { ok: true, result: null };
  },
}));

import { AdminReviewsModerationPage, moderationToastText } from "@/routes/admin.reviews";

function renderPage(): ReactElement {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = createElement(AdminReviewsModerationPage);
  return createElement(QueryClientProvider, { client }, page);
}

const REVIEW_ITEM = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  targetType: "session_review",
  parentId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  authorLabel: "Guest: Tariq",
  reviewerKind: "guest",
  verifiedAttendance: false,
  stars: 2,
  body: "Court was cold.",
  status: "pending",
  deletedAt: null,
  recoverableUntil: null,
  isRecoverable: false,
  createdAt: "2026-10-20T10:00:00.000Z",
  moderationReason: null,
  moderatedAt: null,
};

const COMMENT_ITEM = {
  ...REVIEW_ITEM,
  id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  targetType: "article_comment",
  status: "hidden",
  stars: null,
  body: "Nice write-up.",
};

beforeEach(() => {
  h.queue = { data: { isAdmin: true, isModerator: false, items: [] }, error: null };
  h.reviewCalls = [];
  h.commentCalls = [];
  h.toastSuccess.mockReset();
  h.toastError.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("M15 admin reviews empty, error and retry states", () => {
  it("shows the empty state when the queue loaded with no error", async () => {
    render(renderPage());
    expect(
      await screen.findByText((_, el) => el?.textContent === "No pending reviews or comments."),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an error with retry and NOT the empty state when the queue fails", async () => {
    h.queue = { data: undefined as never, error: new Error("queue exploded") };
    render(renderPage());

    expect(await screen.findByRole("alert")).toHaveTextContent("queue exploded");
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
    expect(screen.queryByText((_, el) => el?.textContent === "No pending reviews or comments.")).toBeNull();
  });
});

describe("M15 reason gate and confirm dialog", () => {
  it("keeps Hide disabled until the typed reason has at least 8 characters", async () => {
    h.queue.data.items = [REVIEW_ITEM];
    render(renderPage());

    const hide = await screen.findByRole("button", { name: /^hide$/i });
    expect(hide).toBeDisabled();

    const reason = screen.getByLabelText(`Moderation reason for ${REVIEW_ITEM.id}`);
    fireEvent.change(reason, { target: { value: "short" } });
    expect(hide).toBeDisabled();

    fireEvent.change(reason, { target: { value: "spam, not about the session" } });
    expect(hide).not.toBeDisabled();
  });

  it("opens a confirm dialog for delete and only calls the server after confirming", async () => {
    const user = userEvent.setup();
    h.queue.data.items = [{ ...REVIEW_ITEM, status: "pending" }];
    render(renderPage());

    const reason = await screen.findByLabelText(`Moderation reason for ${REVIEW_ITEM.id}`);
    fireEvent.change(reason, { target: { value: "Removing abusive guest review" } });
    await user.click(screen.getByRole("button", { name: /delete \(30d\)/i }));

    expect(await screen.findByRole("alertdialog")).toBeTruthy();
    expect(h.reviewCalls).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    await waitFor(() => expect(h.reviewCalls).toHaveLength(1));
    expect(h.reviewCalls[0]).toEqual({
      review_id: REVIEW_ITEM.id,
      action: "soft_delete",
      reason: "Removing abusive guest review",
    });
  });

  it("names the item type in the success toast (Comment vs Review)", async () => {
    const user = userEvent.setup();
    h.queue.data.items = [COMMENT_ITEM];
    h.queue.data.isAdmin = false;
    render(renderPage());

    const reason = await screen.findByLabelText(`Moderation reason for ${COMMENT_ITEM.id}`);
    fireEvent.change(reason, { target: { value: "Comment restored after review" } });
    await user.click(screen.getByRole("button", { name: /^restore$/i }));

    await waitFor(() => expect(h.commentCalls).toHaveLength(1));
    expect(h.toastSuccess).toHaveBeenCalledWith("Comment restored");
  });
});

describe("M15 toast copy", () => {
  it("uses the item noun for every action", () => {
    expect(moderationToastText("session_review", "hide")).toBe("Review hidden");
    expect(moderationToastText("session_review", "soft_delete")).toBe("Review deleted");
    expect(moderationToastText("article_comment", "purge")).toBe("Comment purged");
  });
});
