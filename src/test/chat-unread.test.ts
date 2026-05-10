import { describe, expect, it } from "vitest";
import {
  pruneDeleted,
  reconcileUnread,
  seedSeen,
  type ChatMsgLite,
} from "@/lib/chat-unread";

const msg = (id: string, user_id: string | null = "u-other"): ChatMsgLite => ({
  id,
  user_id,
});

describe("chat unread badge", () => {
  it("seeds cached messages as baseline so reopening the chat shows 0 unread", () => {
    const seen = new Set<string>();
    const cached = [msg("a"), msg("b"), msg("c")];
    seedSeen(seen, cached);

    const { newMessages, unreadDelta } = reconcileUnread(seen, cached, "me");
    expect(newMessages).toEqual([]);
    expect(unreadDelta).toBe(0);
  });

  it("never double-counts when the same messages are refetched", () => {
    const seen = new Set<string>();
    const list = [msg("a"), msg("b")];
    seedSeen(seen, list);

    // Simulate three identical refetches.
    for (let i = 0; i < 3; i++) {
      const r = reconcileUnread(seen, list, "me");
      expect(r.unreadDelta).toBe(0);
      expect(r.newMessages).toHaveLength(0);
    }
  });

  it("increments by the exact number of new messages from other users", () => {
    const seen = new Set<string>();
    seedSeen(seen, [msg("a")]);

    const r = reconcileUnread(
      seen,
      [msg("a"), msg("b"), msg("c"), msg("d", "me")],
      "me",
    );
    // b and c are from others, d is mine -> +2
    expect(r.unreadDelta).toBe(2);
    expect(r.newMessages.map((m) => m.id)).toEqual(["b", "c", "d"]);
  });

  it("ignores edits (same id, different content)", () => {
    const seen = new Set<string>();
    const original: ChatMsgLite[] = [msg("a"), msg("b")];
    seedSeen(seen, original);

    // Same ids, conceptually edited content — should produce no new entries.
    const edited: ChatMsgLite[] = [msg("a"), msg("b")];
    const r = reconcileUnread(seen, edited, "me");
    expect(r.unreadDelta).toBe(0);
    expect(r.newMessages).toEqual([]);
  });

  it("prunes deleted ids from the seen set", () => {
    const seen = new Set<string>(["a", "b", "c"]);
    const removed = pruneDeleted(seen, [msg("a"), msg("c")]);
    expect(removed.sort()).toEqual(["b"]);
    expect([...seen].sort()).toEqual(["a", "c"]);
  });

  it("a deleted message never increases unread on subsequent refetches", () => {
    const seen = new Set<string>();
    const initial = [msg("a"), msg("b"), msg("c")];
    seedSeen(seen, initial);

    // Server deletes "b".
    const afterDelete = [msg("a"), msg("c")];
    const r1 = reconcileUnread(seen, afterDelete, "me");
    expect(r1.unreadDelta).toBe(0);
    expect(r1.removedIds).toEqual(["b"]);

    // Refetch returns the same shrunken list — still no unread.
    const r2 = reconcileUnread(seen, afterDelete, "me");
    expect(r2.unreadDelta).toBe(0);
    expect(r2.newMessages).toEqual([]);

    // Even if the deleted id somehow reappears (e.g. restore), it counts as
    // exactly one new message — not double-counted from history.
    const r3 = reconcileUnread(
      seen,
      [msg("a"), msg("b"), msg("c")],
      "me",
    );
    expect(r3.unreadDelta).toBe(1);
    expect(r3.newMessages.map((m) => m.id)).toEqual(["b"]);
  });

  it("does not count my own new messages toward unread", () => {
    const seen = new Set<string>();
    seedSeen(seen, [msg("a")]);
    const r = reconcileUnread(seen, [msg("a"), msg("b", "me")], "me");
    expect(r.unreadDelta).toBe(0);
    expect(r.newMessages.map((m) => m.id)).toEqual(["b"]);
  });
});
