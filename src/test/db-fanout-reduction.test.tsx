/**
 * DB fan-out reduction — unfiltered realtime listeners made every client
 * re-query on any user's change (load ≈ users²). Pins the reduced shape.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { readFileSync } from "node:fs";
import type { ChatUnreadSnapshot } from "@/lib/chats-unread-snapshot";

const state = vi.hoisted(() => ({
  snapshot: undefined as ChatUnreadSnapshot | undefined,
  from: vi.fn(),
  channel: vi.fn(),
}));
vi.mock("@/hooks/use-chats-unread-total", () => ({
  useChatsUnreadSnapshot: () => ({ snapshot: state.snapshot }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: state.from, channel: state.channel },
}));

import { useSessionsUnread } from "@/lib/session-unread";

const read = (p: string) => readFileSync(p, "utf8");

describe("session list unread badges (hotspot 5)", () => {
  beforeEach(() => {
    state.from.mockReset();
    state.channel.mockReset();
  });

  it("derives per-session counts from the shared snapshot with zero queries or channels", () => {
    state.snapshot = {
      actor_id: "a",
      rows: [
        { kind: "session", key: "s1", unread_count: 3, lifecycle: { status: "scheduled" } },
        { kind: "session", key: "s2", unread_count: 0, lifecycle: { status: "scheduled" } },
        { kind: "session", key: "other", unread_count: 9, lifecycle: { status: "scheduled" } },
        { kind: "session_dm", key: "s1:p", unread_count: 5, lifecycle: null },
      ],
    };
    const { result } = renderHook(() => useSessionsUnread(["s2", "s1", "missing"]));
    expect(result.current).toEqual({ s1: 3, s2: 0 });
    expect(state.from).not.toHaveBeenCalled();
    expect(state.channel).not.toHaveBeenCalled();
  });

  it("returns empty counts before the snapshot loads", () => {
    state.snapshot = undefined;
    const { result } = renderHook(() => useSessionsUnread(["s1"]));
    expect(result.current).toEqual({});
  });
});

describe("LiveNearYou (hotspot 3)", () => {
  it("opens no realtime channel and relies on the feed query's staleTime", () => {
    const src = read("src/components/LiveNearYou.tsx");
    expect(src).not.toMatch(/createSafeChannel|postgres_changes|\.channel\(/);
    expect(src).not.toContain('invalidateQueries({ queryKey: ["discovery-feed"] })');
    const index = read("src/routes/_tabs.index.tsx");
    const feed = index.slice(
      index.indexOf('queryKey: ["discovery-feed"'),
      index.indexOf('queryKey: ["discovery-feed"') + 800,
    );
    const stale = feed.match(/staleTime: ([\d_]+)/);
    expect(Number(stale![1].replace(/_/g, ""))).toBeGreaterThanOrEqual(60_000);
    expect(feed).not.toMatch(/refetchOnWindowFocus/);
  });
});

describe("sessions tab list realtime (hotspot 4)", () => {
  const src = read("src/routes/_tabs.sessions.tsx");

  it("has no unfiltered session_participants channel; cards use the filtered capacity hub", () => {
    expect(src).not.toContain("sessions-list-participants");
    expect(src).not.toMatch(/table: "session_participants" \}/);
    expect(read("src/integrations/supabase/session-capacity-hub.ts")).toContain(
      "filter: `session_id=eq.${sessionId}`",
    );
  });

  it("coalesces sessions UPDATE events for listed ids over a 3s window", () => {
    expect(src).toMatch(/SESSIONS_LIST_UPDATE_DEBOUNCE_MS = 3_000/);
    expect(src).toContain("timer ??= setTimeout(flush, SESSIONS_LIST_UPDATE_DEBOUNCE_MS)");
    expect(src).toContain("listIdsRef.current.has(fresh.id)");
  });
});

describe("PremiumSessionCard telemetry (hotspot 2)", () => {
  it("does not track per-mount capacity status or refresh events", () => {
    const src = read("src/components/cards/PremiumSessionCard.tsx");
    expect(src).not.toContain("session_card.capacity_sub_status");
    expect(src).not.toContain("session_card.capacity_refresh");
  });
});
