import { describe, expect, it } from "vitest";
import { parseChatUnreadSnapshot, summarizeChatUnreads, type ChatUnreadSnapshot } from "@/lib/chats-unread-snapshot";
import { readFileSync } from "node:fs";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";

const snapshot: ChatUnreadSnapshot = { actor_id: "a", rows: [
  { kind: "direct", key: "dm", unread_count: 2, lifecycle: null },
  { kind: "session_dm", key: "s:p1", unread_count: 401, lifecycle: null },
  { kind: "session_dm", key: "s:p2", unread_count: 1, lifecycle: null },
  { kind: "request", key: "pending", unread_count: 1, lifecycle: null },
  { kind: "session", key: "s", unread_count: 3, lifecycle: { status: "scheduled", end_at: "2026-09-26T10:00:00Z" } },
] };
describe("shared unread snapshot", () => {
  it("keeps localized refresh errors after the English fallback spread", () => {
    const english = DOMAIN_DICTIONARIES.en["chats.unreadUnavailable"];
    for (const locale of ["ms", "ar", "id", "tr", "ur", "fr"] as const) {
      expect(DOMAIN_DICTIONARIES[locale]["chats.unreadUnavailable"]).not.toBe(english);
    }
  });
  it("keeps session-private peers separate and shares the real lifecycle boundary", () => {
    const parsed = parseChatUnreadSnapshot(snapshot, "a");
    const before = summarizeChatUnreads(parsed, Date.parse("2026-09-26T12:59:00Z"));
    const after = summarizeChatUnreads(parsed, Date.parse("2026-09-26T13:00:00.001Z"));
    expect(before.total).toBe(408);
    expect(after.total).toBe(405);
    expect(after.counts.get("session_dm:s:p1")).toBe(401);
    expect(after.counts.get("session_dm:s:p2")).toBe(1);
  });
  it("rejects wrong-account, malformed, duplicate and unsafe counts instead of zero", () => {
    expect(() => parseChatUnreadSnapshot(snapshot, "b")).toThrow();
    expect(() => parseChatUnreadSnapshot(null, "a")).toThrow();
    for (const unread_count of [-1, "1", Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => parseChatUnreadSnapshot({ actor_id: "a", rows: [{ ...snapshot.rows[0], unread_count }] }, "a")).toThrow();
    }
    expect(() => parseChatUnreadSnapshot({ actor_id: "a", rows: [snapshot.rows[0], snapshot.rows[0]] }, "a")).toThrow();
  });
  it("inbox and nav use the shared query and inbox no longer counts per thread", () => {
    const hook = readFileSync("src/hooks/use-chats-unread-total.ts", "utf8");
    const inbox = readFileSync("src/routes/_tabs.chats.tsx", "utf8");
    expect(hook).toContain('rpc("get_my_chat_unreads")');
    expect(hook).toContain("cancelRefetch: false");
    expect(inbox).toContain("useChatsUnreadSnapshot()");
    expect(inbox).toContain('["chats-overview", uid]');
    expect(inbox).not.toContain('count: "exact"');
    expect(inbox).not.toContain('from("session_dm_reads")');
  });
});
