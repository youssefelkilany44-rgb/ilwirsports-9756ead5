import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { readFileSync } from "node:fs";
// Aliased: the mock above binds its own `resolve` inside a closure.
import { resolve as resolvePath } from "node:path";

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
  pushAttempts: [] as string[],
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
    const dedupeKey = String(args.dedupeKey ?? "");
    const userIds = args.userIds as string[];
    const alreadySent = new Set(
      h.history
        .filter((row) => row.dedupe_key === dedupeKey)
        .map((row) => row.user_id as string),
    );
    const newlyInserted = userIds.filter((userId) => !alreadySent.has(userId));
    if (h.notificationHistoryOverride !== 0) {
      for (const userId of newlyInserted) {
        h.history.push({ user_id: userId, dedupe_key: dedupeKey });
        h.pushAttempts.push(userId);
      }
    }
    return {
      ok: true,
      attempted: userIds.length,
      history: h.notificationHistoryOverride ?? newlyInserted.length,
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
    { session_id: sessionId, user_id: "player-waitlist", status: "waitlist", attended_at: null },
    { session_id: sessionId, user_id: "player-removed", status: "joined", attended_at: null, moderation_status: "removed" },
  ];
  h.reviews = [{ reviewer_id: "player-2" }];
  h.history = [];
  h.notifications = [];
  h.pushAttempts = [];
  h.notificationHistoryOverride = null;
});

describe("T143 session review nudges", () => {
  it("issues at most one push per eligible player across repeated host requests", async () => {
    h.history = [];

    await (requestSessionReviewNudges as any)({ data: { session_id: sessionId } });
    await (requestSessionReviewNudges as any)({ data: { session_id: sessionId } });

    expect(h.pushAttempts).toHaveLength(3);
    expect(new Set(h.pushAttempts)).toEqual(new Set(["player-1", "player-3", "player-no-show"]));
    expect(h.notifications.map((notification) => notification.dedupeKey))
      .toEqual([`session_review_nudge:${sessionId}`]);
  });

  it("asks joined and QR-attended players who have not reviewed, with one stable push key", async () => {
    // Owner rule 2026-10-26: a joined player who reviews is marked as played and earns
    // attendance XP, so joined players are asked too. A "joined" row needs no check-in stamp.
    const result = await (requestSessionReviewNudges as any)({ data: { session_id: sessionId } });

    expect(result).toMatchObject({ ok: true });
    expect(h.notifications).toHaveLength(1);
    expect(h.notifications[0]).toMatchObject({
      userIds: ["player-1", "player-3", "player-no-show"],
      category: "sessions",
      dedupeKey: `session_review_nudge:${sessionId}`,
      url: `/sessions/${sessionId}`,
    });
    expect(h.pushAttempts).toEqual(["player-1", "player-3", "player-no-show"]);
    expect(h.notifications[0].body).toContain("Saturday football");
  });

  it("does not push again after each eligible player already received one reminder", async () => {
    h.history = [
      { user_id: "player-1", dedupe_key: `session_review_nudge:${sessionId}` },
      { user_id: "player-3", dedupe_key: `session_review_nudge:${sessionId}` },
      { user_id: "player-no-show", dedupe_key: `session_review_nudge:${sessionId}` },
    ];

    const result = await (requestSessionReviewNudges as any)({ data: { session_id: sessionId } });

    expect(result).toMatchObject({ ok: true, capReached: true, notified: 0 });
    expect(h.notifications).toHaveLength(0);
  });

  it("recognizes legacy attempt keys before sending a stable-key push", async () => {
    h.history = [
      { user_id: "player-1", dedupe_key: `session_review_nudge:${sessionId}:1` },
      { user_id: "player-3", dedupe_key: `session_review_nudge:${sessionId}:2` },
      { user_id: "player-no-show", dedupe_key: `session_review_nudge:${sessionId}:1` },
    ];

    const result = await (requestSessionReviewNudges as any)({ data: { session_id: sessionId } });

    expect(result).toMatchObject({ ok: true, capReached: true, notified: 0 });
    expect(h.notifications).toHaveLength(0);
    expect(h.pushAttempts).toHaveLength(0);
  });

  it("never asks waitlisted, moderation-removed, unchecked-in or already-reviewed players", async () => {
    await (requestSessionReviewNudges as any)({ data: { session_id: sessionId } });

    expect(h.pushAttempts).not.toContain("player-waitlist");
    expect(h.pushAttempts).not.toContain("player-removed");
    expect(h.pushAttempts).not.toContain("player-no-qr");
    expect(h.pushAttempts).not.toContain("player-2");
    expect(h.pushAttempts).not.toContain("host-1");
  });

  it("refuses a non-host before sending a notification", async () => {
    h.userId = "player-1";

    await expect((requestSessionReviewNudges as any)({ data: { session_id: sessionId } }))
      .rejects.toThrow("session_host_required");
    expect(h.notifications).toHaveLength(0);
  });

  it("gives the host a WhatsApp share link and the player a gentle review prompt", async () => {
    render(createElement(HostReviewNudges, { sessionId, sessionTitle: "Saturday football" }));
    // C2-04: the share is a button that opens the whatsapp:// scheme (never wa.me,
    // which 302s to api.whatsapp.com and dies in the preview frame). The behaviour
    // pinned is unchanged: the message carries the session title and its link.
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => ({}) as Window);
    const share = screen.getByRole("button", { name: /share on whatsapp/i });
    fireEvent.click(share);
    const shareUrl = new URL(String(openSpy.mock.calls[0]?.[0]));
    openSpy.mockRestore();
    expect(shareUrl.protocol).toBe("whatsapp:");
    expect(shareUrl.searchParams.get("text")).toContain("Saturday football");
    expect(shareUrl.searchParams.get("text")).toContain(`/sessions/${sessionId}`);

    render(createElement(SessionReviewPrompt, { sessionId }));
    expect(screen.getByText(/how was your session/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /leave an honest review/i }).getAttribute("href"))
      .toBe(`/sessions/${sessionId}#leave-review`);
    expect(screen.getByText(/one push.*in-app prompt/i)).toBeTruthy();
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

// ---------------------------------------------------------------------------
// T143 wiring — the nudges are only a feature if the session page reaches
// them. The route is ~1,800 lines of panels, so this is a source pin rather
// than a render: the component's own behaviour is covered in
// 022-rv-review-ui.test.tsx, and what needs proving here is that the page
// actually mounts it.
// ---------------------------------------------------------------------------

describe("T143 the session page mounts the review surfaces", () => {
  const route = readFileSync(
    resolvePath(process.cwd(), "src/routes/sessions.$sessionId.tsx"),
    "utf8",
  );

  it("renders the review section on the session page", () => {
    expect(route).toContain("<SessionReviewSection");
    expect(route).toContain('from "@/components/reviews/SessionReviewSection"');
  });

  it("passes the host flag and the review state through", () => {
    expect(route).toContain("isHost={isHost}");
    expect(route).toContain("canReview={!!reviewState?.canReview}");
    expect(route).toContain("alreadyReviewed={!!reviewState?.alreadyReviewed}");
  });

  it("reads the review state from the server rather than guessing locally", () => {
    expect(route).toContain("getSessionReviewState");
    expect(route).toContain("submitSessionReview");
    // The eligibility decision must not be re-derived from the page's own
    // participant list — that is what the RPC exists to settle.
    expect(route).not.toMatch(/participantStatus === "attended"/);
  });

  it("the section composes the host card, the player prompt and the anchor", () => {
    const section = readFileSync(
      resolvePath(process.cwd(), "src/components/reviews/SessionReviewSection.tsx"),
      "utf8",
    );
    expect(section).toContain("HostReviewNudges");
    expect(section).toContain("SessionReviewPrompt");
    expect(section).toContain("SessionReviewForm");
    expect(section).toContain('id="leave-review"');
  });
});
