import { describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ actor: "actor", listeners: new Set<() => void>() }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => auth.actor }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: (fn: () => void) => { auth.listeners.add(fn); return () => auth.listeners.delete(fn); } } }));
import { loadInboxPages, parseInboxPage, type ChatInboxRecord } from "@/lib/chat-inbox-pages";
import { projectInboxRecords } from "@/lib/chat-inbox-projection";

const record = (n: number): ChatInboxRecord => ({
  key: `direct:${String(n).padStart(3,"0")}`, kind: "direct", ref_id: String(n).padStart(3,"0"),
  participant_id: null, peer_id: `peer${n}`, is_host: false, title: null, avatar_url: null, session: null,
  last_at: "2026-09-26T10:00:00Z", profile: null,
  last: { body: "hello", kind: "text", sender_id: `peer${n}`, created_at: "2026-09-26T10:00:00Z", deleted: false },
});
const page = (rows: ChatInboxRecord[], next: string | null = null) => ({ actor_id: "actor", rows, next });
describe("complete bounded inbox enumeration", () => {
  it("retrieves205 summaries in three page requests rather than one per conversation", async () => {
    auth.actor = "actor";
    const all = Array.from({ length: 205 }, (_, n) => record(n));
    const request = vi.fn(async (after: string | null) => {
      const start = after ? all.findIndex((r) => r.key === after) + 1 : 0;
      const rows = all.slice(start, start + 100);
      return page(rows, start + 100 < all.length ? rows.at(-1)!.key : null);
    });
    expect(await loadInboxPages("actor", request)).toEqual(all);
    expect(request).toHaveBeenCalledTimes(3);
  });
  it("rejects wrong actors, duplicated/backward cursors and missing navigation identities", () => {
    expect(() => parseInboxPage({ ...page([record(1)]), actor_id: "other" }, "actor", null)).toThrow();
    expect(() => parseInboxPage(page([record(1),record(1)]), "actor", null)).toThrow();
    expect(() => parseInboxPage(page([record(1)],"direct:000"), "actor", null)).toThrow();
    expect(() => parseInboxPage(page([{ ...record(1), peer_id: null }]), "actor", null)).toThrow();
  });
  it("does not return a partial successful inbox after a later-page failure", async () => {
    auth.actor = "actor";
    const request = vi.fn().mockResolvedValueOnce(page([record(1)],"direct:001")).mockRejectedValueOnce(new Error("offline"));
    await expect(loadInboxPages("actor", request)).rejects.toThrow("offline");
  });
  it("stops before another page after cancellation or an in-flight A-B-A switch", async () => {
    const controller = new AbortController(); auth.actor = "actor";
    const request = vi.fn(async () => { controller.abort(); return page([record(1)],"direct:001"); });
    await expect(loadInboxPages("actor", request, controller.signal)).rejects.toThrow(/cancelled/);
    expect(request).toHaveBeenCalledTimes(1);
    const switched = vi.fn(async () => {
      auth.actor = "other"; auth.listeners.forEach((fn) => fn());
      auth.actor = "actor"; auth.listeners.forEach((fn) => fn());
      return page([record(1)],"direct:001");
    });
    await expect(loadInboxPages("actor", switched)).rejects.toThrow(/Account changed/);
    expect(switched).toHaveBeenCalledTimes(1);
  });
  it("accepts240 Unicode codepoints without mistaking UTF16 units for characters", () => {
    const item = record(1); item.last!.body = "\u{1F44B}".repeat(240);
    expect(parseInboxPage(page([item]), "actor", null).rows).toHaveLength(1);
  });
  it("preserves private navigation, hidden previews and shared session lifecycle", () => {
    const privateRow: ChatInboxRecord = { ...record(1), kind: "session_dm", key: "session_dm:session:participant", ref_id: "session", participant_id: "participant", peer_id: "host", session: { id: "session", title: "Training", host_id: "host" }, last: { ...record(1).last!, body: null, deleted: true } };
    const session: ChatInboxRecord = { ...record(2), kind: "session", key: "session:fixture", ref_id: "fixture", peer_id: null, session: { id: "fixture", title: "Past", host_id: "actor", status: "completed" }, is_host: true };
    const rows = projectInboxRecords([session,privateRow], "actor");
    expect(rows[0]).toMatchObject({ kind: "session_dm", sessionId: "session", participantUserId: "participant", otherUserId: "host", preview: "Message deleted", contextTitle: "Training" });
    expect(rows[1]).toMatchObject({ kind: "session", lifecycle: "ended", readOnly: true, isHost: true });
  });
});
