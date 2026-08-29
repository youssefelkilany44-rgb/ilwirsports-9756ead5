import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  CHAT_SEGMENTS,
  ONLINE_WINDOW_MS,
  chatSegmentOf,
  filterBySegment,
  isArchivedRow,
  presenceState,
  segmentCounts,
  showsLifecycle,
  visibleSegments,
} from "@/lib/chat-inbox";

import type { InboxRow } from "@/lib/chat-inbox";

const session: InboxRow = { kind: "session" };
const club: InboxRow = { kind: "club" };
const dm: InboxRow = { kind: "direct", otherUserId: "u1" };
const hostThread: InboxRow = { kind: "session_dm", otherUserId: "u2" };

describe("a thread lands in exactly one segment", () => {
  it("splits the four kinds the inbox actually holds", () => {
    expect(chatSegmentOf(session)).toBe("sessions");
    expect(chatSegmentOf(club)).toBe("clubs");
    expect(chatSegmentOf(dm)).toBe("people");
    // A host thread is a DM by shape but about one session — burying it among
    // friends is how hosts get ignored.
    expect(chatSegmentOf(hostThread)).toBe("hosts");
  });

  it("counts every row once and only once", () => {
    const counts = segmentCounts([session, session, club, dm, hostThread]);
    expect(counts.all).toBe(5);
    expect(counts.sessions + counts.clubs + counts.people + counts.hosts).toBe(counts.all);
    expect(counts).toMatchObject({ sessions: 2, clubs: 1, people: 1, hosts: 1 });
  });

  it("filters to the segment, and 'all' keeps everything", () => {
    const rows = [session, club, dm, hostThread];
    expect(filterBySegment(rows, "people")).toEqual([dm]);
    expect(filterBySegment(rows, "hosts")).toEqual([hostThread]);
    expect(filterBySegment(rows, "all")).toHaveLength(4);
  });

  it("does not mutate the caller's array", () => {
    const rows = [session, dm];
    filterBySegment(rows, "all").push(club);
    expect(rows).toHaveLength(2);
  });
});

describe("empty segments do not become dead ends", () => {
  it("hides clubs and hosts when there are none", () => {
    const v = visibleSegments(segmentCounts([session, dm]));
    expect(v).toEqual(["all", "sessions", "people"]);
  });

  it("shows them as soon as one exists", () => {
    expect(visibleSegments(segmentCounts([session, dm, hostThread]))).toContain("hosts");
    expect(visibleSegments(segmentCounts([club]))).toContain("clubs");
  });

  it("keeps Sessions and People pinned even at zero, so the bar does not jump", () => {
    const v = visibleSegments(segmentCounts([]));
    expect(v).toEqual(["all", "sessions", "people"]);
  });

  it("never invents a segment outside the known set", () => {
    for (const s of visibleSegments(segmentCounts([session, club, dm, hostThread]))) {
      expect(CHAT_SEGMENTS).toContain(s);
    }
  });
});

describe("'Live' belongs to fixtures, not to friendships", () => {
  it("never shows a lifecycle chip on a plain DM", () => {
    // The bug: `lifecycle ?? "active"` gave every DM a green "Live" badge with
    // a broadcast icon, so the badge appeared on every row and meant nothing.
    expect(showsLifecycle(dm)).toBe(false);
    expect(showsLifecycle({ ...dm, lifecycle: undefined })).toBe(false);
  });

  it("shows it on session and club group chats", () => {
    expect(showsLifecycle(session)).toBe(true);
    expect(showsLifecycle(club)).toBe(true);
  });

  it("shows it on a host thread only once the session is over", () => {
    // "This match was cancelled" is worth saying on a host thread.
    // "Live" is not — the person is not live, the match is.
    expect(showsLifecycle(hostThread)).toBe(false);
    expect(showsLifecycle({ ...hostThread, lifecycle: "cancelled" })).toBe(true);
    expect(showsLifecycle({ ...hostThread, lifecycle: "ended" })).toBe(true);
  });

  it("treats over-and-done states as archived, not merely quiet", () => {
    expect(isArchivedRow({ ...session, lifecycle: "ended" })).toBe(true);
    expect(isArchivedRow({ ...session, lifecycle: "blocked" })).toBe(true);
    expect(isArchivedRow({ ...session, lifecycle: "upcoming" })).toBe(false);
    expect(isArchivedRow(dm)).toBe(false);
  });
});

describe("presence is real or it is absent", () => {
  const now = Date.parse("2026-08-30T12:00:00Z");
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it("is online inside the same 5-minute window the admin console uses", () => {
    expect(ONLINE_WINDOW_MS).toBe(5 * 60 * 1000);
    expect(presenceState(ago(60_000), now)).toEqual({ state: "online" });
    expect(presenceState(ago(ONLINE_WINDOW_MS), now)).toEqual({ state: "online" });
  });

  it("degrades to a minutes-ago reading, then to nothing", () => {
    expect(presenceState(ago(20 * 60_000), now)).toEqual({ state: "recent", minutes: 20 });
    expect(presenceState(ago(3 * 60 * 60_000), now)).toBeNull();
  });

  it("says nothing at all when there is no signal", () => {
    // Silence beats a badge that is decoration — that was the "Live" mistake.
    expect(presenceState(null, now)).toBeNull();
    expect(presenceState(undefined, now)).toBeNull();
    expect(presenceState("not a date", now)).toBeNull();
  });

  it("treats a clock skewed into the future as now, not as a negative age", () => {
    expect(presenceState(new Date(now + 30_000).toISOString(), now)).toEqual({ state: "online" });
  });
});

describe("the chats tab uses the segments", () => {
  it("no longer filters the inbox by lifecycle pills", () => {
    const src = readFileSync("src/routes/_tabs.chats.tsx", "utf8");
    expect(src).toContain("chat-inbox");
    expect(src).toContain("filterBySegment");
    // The eight-pill lifecycle row is gone.
    expect(src).not.toContain('"cancelled",\n                "blocked",');
  });

  it("gates the lifecycle chip instead of drawing it on every row", () => {
    const src = readFileSync("src/routes/_tabs.chats.tsx", "utf8");
    expect(src).toMatch(/showsLifecycle\(row\)\s*&&/);
  });
});
