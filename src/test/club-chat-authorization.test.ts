import { describe, expect, it } from "vitest";
import {
  isUserMuted,
  filterMessagesForViewer,
  checkRateLimit,
  ClubChatMessage,
} from "@/lib/club-chat.functions";

describe("T-CH11: Club Chat Authorization, Mute, and Retention Logic", () => {
  it("determines user mute status accurately based on timestamp", () => {
    const now = Date.now();

    // 1. Muted until 10 minutes in the future -> muted
    expect(
      isUserMuted(
        { muted_until: new Date(now + 10 * 60 * 1000).toISOString() },
        now
      )
    ).toBe(true);

    // 2. Mute expired 1 second ago -> not muted
    expect(
      isUserMuted(
        { muted_until: new Date(now - 1000).toISOString() },
        now
      )
    ).toBe(false);

    // 3. Null or undefined mute -> not muted
    expect(isUserMuted(null, now)).toBe(false);
    expect(isUserMuted(undefined, now)).toBe(false);
  });

  it("omits soft-deleted messages from the viewer feed", () => {
    const messages: ClubChatMessage[] = [
      {
        id: "msg_1",
        channel_id: "chan_1",
        sender_id: "user_a",
        body: "Hello arena",
        deleted_at: null,
        created_at: new Date().toISOString(),
      },
      {
        id: "msg_2",
        channel_id: "chan_1",
        sender_id: "user_b",
        body: "Violating message",
        deleted_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
      {
        id: "msg_3",
        channel_id: "chan_1",
        sender_id: "user_c",
        body: "Next match starts soon",
        deleted_at: null,
        created_at: new Date().toISOString(),
      },
    ];

    const result = filterMessagesForViewer(messages, { viewerId: "user_a" });
    expect(result.map((m) => m.id)).toEqual(["msg_1", "msg_3"]);
    expect(result.some((m) => m.id === "msg_2")).toBe(false);
  });

  it("omits messages from blocked users", () => {
    const messages: ClubChatMessage[] = [
      {
        id: "msg_1",
        channel_id: "chan_1",
        sender_id: "user_friendly",
        body: "Good game",
        deleted_at: null,
        created_at: new Date().toISOString(),
      },
      {
        id: "msg_2",
        channel_id: "chan_1",
        sender_id: "user_toxic",
        body: "Spam content",
        deleted_at: null,
        created_at: new Date().toISOString(),
      },
    ];

    const result = filterMessagesForViewer(messages, {
      viewerId: "user_victim",
      blockedUserIds: ["user_toxic"],
    });

    expect(result.length).toBe(1);
    expect(result[0].id).toBe("msg_1");
    expect(result[0].sender_id).toBe("user_friendly");
  });

  it("drops messages older than the retention cutoff window", () => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const cutoff = new Date(now - 90 * dayMs).toISOString();

    const messages: ClubChatMessage[] = [
      {
        id: "msg_recent",
        channel_id: "chan_1",
        sender_id: "user_a",
        body: "Recent message",
        deleted_at: null,
        created_at: new Date(now - 10 * dayMs).toISOString(),
      },
      {
        id: "msg_expired",
        channel_id: "chan_1",
        sender_id: "user_b",
        body: "Message from 95 days ago",
        deleted_at: null,
        created_at: new Date(now - 95 * dayMs).toISOString(),
      },
    ];

    const result = filterMessagesForViewer(messages, {
      viewerId: "user_a",
      retentionCutoff: cutoff,
    });

    expect(result.length).toBe(1);
    expect(result[0].id).toBe("msg_recent");
  });

  it("enforces rate-limit (max 5 messages per 10 seconds)", () => {
    const now = 1_000_000;

    // 4 messages within the last 10 seconds -> allowed
    const underLimit = [now - 8000, now - 6000, now - 4000, now - 2000];
    expect(checkRateLimit(underLimit, now, 5, 10_000).allowed).toBe(true);

    // 5 messages within the last 10 seconds -> rejected
    const atLimit = [now - 9000, now - 7000, now - 5000, now - 3000, now - 1000];
    const check = checkRateLimit(atLimit, now, 5, 10_000);
    expect(check.allowed).toBe(false);
    expect(check.remainingMs).toBeGreaterThan(0);

    // Messages older than window expire and allow new ones
    const expiredHistory = [now - 15000, now - 12000, now - 11000, now - 3000, now - 1000];
    expect(checkRateLimit(expiredHistory, now, 5, 10_000).allowed).toBe(true);
  });
});
