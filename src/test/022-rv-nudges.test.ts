import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

const h = vi.hoisted(() => ({
  userId: "host-1",
  session: {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Saturday football",
    host_id: "host-1",
    end_at: "2026-10-22T10:00:00.000Z",
  } as Record<string, unknown> | null,
  participants: [] as Array<Record<string, unknown>>,
  reviews: [] as Array<Record<string, unknown>>,
  history: [] as Array<Record<string, unknown>>,
  notifications: [] as Array<Record<string, unknown>>,
  notificationHistoryOverride: null as number | null,
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain: any = {
      inputValidator: () => chain,
      middleware: () => chain,
      handler: (fn: any) => Object.assign(
        (args: any) => fn({ ...args, context: {
          userId: h.userId,
          supabase: {
            from: () => ({
              select: () => ({
                eq: () => ({ maybeSingle: async () => ({ data: h.session, error: null }) }),
              }),
            }),
          },
        } }),
        { handler: fn },
      ),
    };
    return chain;
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let filters: Array<[string, unknown]> = [];
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => { filters = [...filters, [column, value]]; return query; },
        in: (column: string, value: unknown) => { filters = [...filters, [column, value]]; return query; },
        maybeSingle: async () => ({ data: h.session, error: null }),
        then: (resolve: (value: unknown) => unknown) => {
          const rows = table === "session_participants"
            ? h.participants.filter((row) => filters.every(([key, value]) => row[key] === value))
            : table === "session_reviews"
              ? h.reviews
              : table === "notification_history"
                ? h.history.filter((row) => filters.every(([key, value]) => Array.isArray(value) ? value.includes(row[key]) : row[key] === value))
                : [];
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return query;
    },
  },
}));
vi.mock("@/lib/notify.server", () => ({
  notifyUsers: async (args: Record<string, unknown>) => {
    h.notifications.push(args);
    return {
      ok: true,
      attempted: (args.userIds as string[]).length,
      history: h.notificationHistoryOverride ?? (args.userIds as string[]).length,
    };
  },
}));

import { requestSessionReviewNudges } from "@/lib/session-reviews.nudges.functions";
import { HostReviewNudges, SessionReviewPrompt } from "@/components/reviews/SessionReviewNudges";

const sessionId = "11111111-1111-4111-8111-111111111111";

afterEach(cleanup);
beforeEach(() => {
  h.userId = "host-1";
  h.session = {
    id: sessionId,
    title: "Saturday football",
    host_id: "host-1",
    end_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  };
  h.participants = [
    { session_id: sessionId, user_id: "host-1", status: "attended", attended_at: "2026-10-22T10:00:00.000Z" },
    { session_id: sessionId, user_id: "player-1", status: "attended", attended_at: "2026-10-22T10:00:00.000Z" },
    { session_id: sessionId, user_id: "player-2", status: "attended", attended_at: "2026-10-22T10:00:00.000Z" },
    { session_id: sessionId, user_id: "player-3", status: "attended", attended_at: "2026-10-22T10:00:00.000Z" },
    { session_id: sessionId, user_id: "player-no-qr", status: "attended", attended_at: null },
    { session_id: sessionId, user_id: "player-no-show", status: "joined", attended_at: null },
  ];
  h.reviews = [{ reviewer_id: "player-2" }];
  h.history = [
    { user_id: "player-1", dedupe_key: `session_review_nudge:${sessionId}:1` },
    { user_id: "player-1", dedupe_key: `session_review_nudge:${sessionId}:2` },
    { user_id: "player-3", dedupe_key: `session_review_nudge:${sessionId}:1` },
  ];
  h.notifications = [];
  h.notificationHistoryOverride = null;
});

describe("T143 session review nudges", () => {
  it("notifies only QR-attended players without a review and caps each at two nudges", async () => {
    const result = await (requestSessionReviewNudges as any)({ data: { session_id: sessionId } });

    expect(result).toMatchObject({ ok: true });
    expect(h.notifications).toHaveLength(1);
    expect(h.notifications[0]).toMatchObject({
      userIds: ["player-3"],
      category: "sessions",
      dedupeKey: `session_review_nudge:${sessionId}:2`,
      url: `/sessions/${sessionId}`,
    });
    expect(h.notifications[0].body).toContain("Saturday football");
  });

  it("does not notify again after both reminders were recorded", async () => {
    h.history = [
      { user_id: "player-1", dedupe_key: `session_review_nudge:${sessionId}:1` },
      { user_id: "player-1", dedupe_key: `session_review_nudge:${sessionId}:2` },
      { user_id: "player-3", dedupe_key: `session_review_nudge:${sessionId}:1` },
      { user_id: "player-3", dedupe_key: `session_review_nudge:${sessionId}:2` },
    ];

    const result = await (requestSessionReviewNudges as any)({ data: { session_id: sessionId } });

    expect(result).toMatchObject({ ok: true, capReached: true, notified: 0 });
    expect(h.notifications).toHaveLength(0);
  });

  it("refuses a non-host before sending a notification", async () => {
    h.userId = "player-1";

    await expect((requestSessionReviewNudges as any)({ data: { session_id: sessionId } }))
      .rejects.toThrow("session_host_required");
    expect(h.notifications).toHaveLength(0);
  });

  it("gives the host a WhatsApp share link and the player a gentle review prompt", async () => {
    render(createElement(HostReviewNudges, { sessionId, sessionTitle: "Saturday football" }));
    const share = screen.getByRole("link", { name: /share on whatsapp/i });
    const shareUrl = new URL(share.getAttribute("href")!);
    expect(shareUrl.hostname).toBe("wa.me");
    expect(shareUrl.searchParams.get("text")).toContain("Saturday football");
    expect(shareUrl.searchParams.get("text")).toContain(`/sessions/${sessionId}`);

    render(createElement(SessionReviewPrompt, { sessionId }));
    expect(screen.getByText(/how was your session/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /leave an honest review/i }).getAttribute("href"))
      .toBe(`/sessions/${sessionId}#leave-review`);
  });

  it("lets the host send an in-app nudge from the collect-reviews card", async () => {
    render(createElement(HostReviewNudges, { sessionId, sessionTitle: "Saturday football" }));

    fireEvent.click(screen.getByRole("button", { name: /send review reminder/i }));

    await waitFor(() => expect(h.notifications).toHaveLength(1));
    expect(screen.getByRole("status").textContent).toMatch(/reminder sent/i);
  });

  it("does not claim there were no eligible players when notification preferences suppress delivery", async () => {
    h.notificationHistoryOverride = 0;
    render(createElement(HostReviewNudges, { sessionId, sessionTitle: "Saturday football" }));

    fireEvent.click(screen.getByRole("button", { name: /send review reminder/i }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/reminders disabled/i));
    expect(screen.getByRole("status").textContent).not.toMatch(/no eligible attendees/i);
  });
});
