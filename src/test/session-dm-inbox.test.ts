/**
 * Host↔player private threads live in their own table and were absent from the
 * Chats inbox, so a host's private message to a player was only findable by
 * remembering which session it belonged to. These lock the grouping, the peer
 * resolution, and the admin-visibility boundary.
 */
import { describe, expect, it } from "vitest";
import {
  groupSessionDmThreads,
  previewFor,
  threadKey,
  unreadCount,
  type SessionDmMessageRow,
} from "@/lib/session-dm-inbox";

const HOST = "host-1";
const PLAYER = "player-1";
const OTHER_PLAYER = "player-2";
const SESSION = "session-1";

const msg = (over: Partial<SessionDmMessageRow>): SessionDmMessageRow => ({
  session_id: SESSION,
  participant_user_id: PLAYER,
  sender_id: HOST,
  body: "hello",
  media_url: null,
  hidden_at: null,
  created_at: "2026-08-27T10:00:00.000Z",
  ...over,
});

const hosts = new Map<string, string | null>([[SESSION, HOST]]);

describe("groupSessionDmThreads", () => {
  it("collapses a conversation into one row, not one row per message", () => {
    const threads = groupSessionDmThreads(
      [
        msg({ created_at: "2026-08-27T10:00:00.000Z", body: "first" }),
        msg({ created_at: "2026-08-27T11:00:00.000Z", body: "second" }),
        msg({ created_at: "2026-08-27T12:00:00.000Z", body: "latest" }),
      ],
      PLAYER,
      hosts,
    );
    expect(threads).toHaveLength(1);
    expect(threads[0].lastBody).toBe("latest");
  });

  it("keeps threads with different participants apart", () => {
    const threads = groupSessionDmThreads(
      [msg({}), msg({ participant_user_id: OTHER_PLAYER })],
      HOST,
      hosts,
    );
    expect(threads).toHaveLength(2);
    expect(new Set(threads.map((t) => t.key)).size).toBe(2);
  });

  it("resolves the peer as the host when the viewer is the player", () => {
    const [thread] = groupSessionDmThreads([msg({})], PLAYER, hosts);
    expect(thread.viewerIsHost).toBe(false);
    expect(thread.peerUserId).toBe(HOST);
  });

  it("resolves the peer as the player when the viewer is the host", () => {
    const [thread] = groupSessionDmThreads([msg({})], HOST, hosts);
    expect(thread.viewerIsHost).toBe(true);
    expect(thread.peerUserId).toBe(PLAYER);
  });

  it("does not leak other people's threads into an admin's inbox", () => {
    // RLS also lets admins SELECT these rows. An admin is neither side here.
    const threads = groupSessionDmThreads([msg({})], "admin-9", hosts);
    expect(threads).toEqual([]);
  });

  it("marks whether the last message was mine, for the 'You:' prefix", () => {
    const mine = groupSessionDmThreads([msg({ sender_id: PLAYER })], PLAYER, hosts);
    expect(mine[0].lastFromMe).toBe(true);
    const theirs = groupSessionDmThreads([msg({ sender_id: HOST })], PLAYER, hosts);
    expect(theirs[0].lastFromMe).toBe(false);
  });

  it("orders the inbox newest conversation first", () => {
    const threads = groupSessionDmThreads(
      [
        msg({ participant_user_id: PLAYER, created_at: "2026-08-27T09:00:00.000Z" }),
        msg({ participant_user_id: OTHER_PLAYER, created_at: "2026-08-27T18:00:00.000Z" }),
      ],
      HOST,
      hosts,
    );
    expect(threads[0].participantUserId).toBe(OTHER_PLAYER);
  });

  it("survives a session whose host is unknown", () => {
    const [thread] = groupSessionDmThreads([msg({})], PLAYER, new Map());
    expect(thread.peerUserId).toBeNull();
  });

  it("is empty for no messages", () => {
    expect(groupSessionDmThreads([], PLAYER, hosts)).toEqual([]);
  });
});

describe("previewFor", () => {
  const base = groupSessionDmThreads([msg({})], PLAYER, hosts)[0];

  it("shows the message text", () => {
    expect(previewFor(base)).toBe("hello");
  });

  it("says a deleted message was deleted rather than showing its body", () => {
    const [t] = groupSessionDmThreads([msg({ hidden_at: "2026-08-27T12:00:00Z" })], PLAYER, hosts);
    expect(previewFor(t)).toBe("Message deleted");
  });

  it("labels a photo-only message", () => {
    const [t] = groupSessionDmThreads(
      [msg({ body: null, media_url: "https://example.test/a.jpg" })],
      PLAYER,
      hosts,
    );
    expect(previewFor(t)).toBe("📷 Photo");
  });

  it("invites a first message on an empty thread", () => {
    const [t] = groupSessionDmThreads([msg({ body: "   " })], PLAYER, hosts);
    expect(previewFor(t)).toBe("Say salaam");
  });
});

describe("unreadCount", () => {
  const messages = [
    msg({ created_at: "2026-08-27T10:00:00.000Z", sender_id: HOST }),
    msg({ created_at: "2026-08-27T11:00:00.000Z", sender_id: HOST }),
    msg({ created_at: "2026-08-27T12:00:00.000Z", sender_id: PLAYER }),
  ];
  const [thread] = groupSessionDmThreads(messages, PLAYER, hosts);

  it("counts everything incoming when the thread was never opened", () => {
    expect(unreadCount(messages, thread, PLAYER, null)).toBe(2);
  });

  it("counts only what arrived after the last read", () => {
    expect(unreadCount(messages, thread, PLAYER, "2026-08-27T10:30:00.000Z")).toBe(1);
  });

  it("never counts my own messages as unread", () => {
    expect(unreadCount(messages, thread, HOST, null)).toBe(1); // only PLAYER's message
  });

  it("ignores deleted messages", () => {
    const withHidden = [...messages, msg({ created_at: "2026-08-27T13:00:00.000Z", hidden_at: "x" })];
    expect(unreadCount(withHidden, thread, PLAYER, null)).toBe(2);
  });

  it("does not count another thread's messages", () => {
    const cross = [...messages, msg({ participant_user_id: OTHER_PLAYER, sender_id: HOST })];
    expect(unreadCount(cross, thread, PLAYER, null)).toBe(2);
  });
});

describe("threadKey", () => {
  it("is stable and unique per session+participant pair", () => {
    expect(threadKey("s", "p")).toBe("s:p");
    expect(threadKey("s", "p")).not.toBe(threadKey("s", "q"));
  });
});
