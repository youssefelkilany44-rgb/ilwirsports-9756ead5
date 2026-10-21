// 021 T061 / FR-047 (CLB-FR-09; PIP 04:C1.4). Pure characterization of the chat helpers in
// src/lib/club-chat.functions.ts: the read-state fail-closed rule, the mute boundary, and the viewer filter that hides
// soft-deleted messages, blocked senders and messages older than retention. Evidence class: LOCAL_TESTED (pure function).
// The SQL side of the same rules is in 021-ver-clubs-chat-sql.test.ts (LOCAL_RUNTIME_PROVEN).
import { describe, expect, it } from "vitest";
import { filterMessagesForViewer, isUserMuted, resolveChannelReadState } from "@/lib/club-chat.functions";

const NOW = Date.parse("2026-10-19T12:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function msg(over: Record<string, unknown>) {
  return {
    id: "m",
    channel_id: "c",
    sender_id: "00000000-0000-4000-8000-00000000000a",
    body: "hello",
    deleted_at: null,
    created_at: iso(NOW - 60_000),
    ...over,
  } as any;
}

describe("VER clubs T061 — chat read state fails closed (CLB-FR-09)", () => {
  it("a channel read that throws is an error with reason schema, never disabled or unshipped, even with no channel row", () => {
    expect(resolveChannelReadState({ channelError: new Error("boom"), channel: null, provisionError: null, canBypassDisabled: false }))
      .toEqual({ status: "error", reason: "schema" });
    expect(resolveChannelReadState({ channelError: { code: "42P01" }, channel: { enabled: true }, provisionError: null, canBypassDisabled: false }))
      .toEqual({ status: "error", reason: "schema" });
  });

  it("a failed auto-provision is an error, and no row with no error at all also fails closed rather than claiming unshipped", () => {
    expect(resolveChannelReadState({ channelError: null, channel: null, provisionError: new Error("insert denied"), canBypassDisabled: false }))
      .toEqual({ status: "error", reason: "schema" });
    expect(resolveChannelReadState({ channelError: null, channel: null, provisionError: null, canBypassDisabled: false }))
      .toEqual({ status: "error", reason: "schema" });
  });

  it("only a real disabled channel for a plain reader is disabled/unshipped; an enabled channel or a bypassing admin is ready", () => {
    expect(resolveChannelReadState({ channelError: null, channel: { enabled: false }, provisionError: null, canBypassDisabled: false }))
      .toEqual({ status: "disabled", reason: "unshipped" });
    expect(resolveChannelReadState({ channelError: null, channel: { enabled: true }, provisionError: null, canBypassDisabled: false }))
      .toEqual({ status: "ready", reason: null });
    expect(resolveChannelReadState({ channelError: null, channel: { enabled: false }, provisionError: null, canBypassDisabled: true }))
      .toEqual({ status: "ready", reason: null });
  });
});

describe("VER clubs T061 — mute boundary (CLB-FR-09, muted send denied)", () => {
  it("a mute is active only while muted_until is strictly in the future", () => {
    expect(isUserMuted(null, NOW)).toBe(false);
    expect(isUserMuted(undefined, NOW)).toBe(false);
    expect(isUserMuted({ muted_until: iso(NOW + 60_000) }, NOW)).toBe(true);
    expect(isUserMuted({ muted_until: iso(NOW) }, NOW)).toBe(false);
    expect(isUserMuted({ muted_until: iso(NOW - 60_000) }, NOW)).toBe(false);
  });
});

describe("VER clubs T061 — viewer filter (CLB-FR-09, unauthorized reader cannot see body)", () => {
  const BLOCKED = "00000000-0000-4000-8000-0000000000b1";
  const OWN = "00000000-0000-4000-8000-0000000000a1";

  it("drops soft-deleted messages, messages from blocked senders, and messages older than the retention cutoff", () => {
    const kept = msg({ id: "kept", sender_id: OWN });
    const messages = [
      kept,
      msg({ id: "deleted", sender_id: OWN, deleted_at: iso(NOW - 1_000) }),
      msg({ id: "blocked", sender_id: BLOCKED }),
      msg({ id: "expired", sender_id: OWN, created_at: iso(NOW - 10 * 86_400_000) }),
    ];
    const visible = filterMessagesForViewer(messages, {
      viewerId: OWN,
      blockedUserIds: [BLOCKED],
      retentionCutoff: iso(NOW - 7 * 86_400_000),
    });
    expect(visible.map((m: any) => m.id)).toEqual(["kept"]);
  });

  it("with no blocks and no cutoff, every non-deleted message stays visible, and a blocked sender is shown when not blocked", () => {
    const messages = [msg({ id: "a", sender_id: BLOCKED }), msg({ id: "b", sender_id: OWN, deleted_at: iso(NOW) })];
    expect(filterMessagesForViewer(messages, { viewerId: OWN }).map((m: any) => m.id)).toEqual(["a"]);
  });
});
