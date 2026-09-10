import { describe, expect, it } from "vitest";
import {
  SESSION_CHAT_GRACE_MS,
  classifySessionChatLifecycle,
  isSessionChatActive,
} from "@/lib/session-chat-lifecycle";

const NOW = Date.parse("2026-09-10T12:00:00Z");
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

describe("session chat lifecycle — one source of truth", () => {
  it("keeps a chat open through the full grace window after the session ends", () => {
    const justInside = { status: "scheduled", end_at: iso(-(SESSION_CHAT_GRACE_MS - 60_000)) };
    const justOutside = { status: "scheduled", end_at: iso(-(SESSION_CHAT_GRACE_MS + 60_000)) };
    expect(isSessionChatActive(justInside, "joined", NOW)).toBe(true);
    expect(isSessionChatActive(justOutside, "joined", NOW)).toBe(false);
    expect(classifySessionChatLifecycle(justOutside, "joined", NOW)).toBe("locked");
  });

  it("never counts a chat the viewer was kicked from", () => {
    const live = { status: "live", start_at: iso(-30 * 60_000) };
    expect(classifySessionChatLifecycle(live, "kicked", NOW)).toBe("blocked");
    expect(isSessionChatActive(live, "kicked", NOW)).toBe(false);
  });

  it("treats cancelled, completed, locked and ended chats as closed", () => {
    for (const row of [
      { status: "cancelled" },
      { status: "completed" },
      { status: "scheduled", chat_status: "locked" },
      { status: "scheduled", chat_status: "ended" },
      { status: "scheduled", chat_status: "cancelled" },
    ]) {
      expect(isSessionChatActive(row, "joined", NOW)).toBe(false);
    }
  });

  it("counts upcoming and live chats", () => {
    expect(classifySessionChatLifecycle({ status: "scheduled", start_at: iso(60 * 60_000) }, "joined", NOW)).toBe(
      "upcoming",
    );
    expect(classifySessionChatLifecycle({ status: "live", start_at: iso(-10 * 60_000) }, "joined", NOW)).toBe(
      "active",
    );
    expect(isSessionChatActive({ status: "scheduled", start_at: iso(60 * 60_000) }, "joined", NOW)).toBe(true);
  });

  it("falls back to a two hour session when only a start time is known", () => {
    const stale = { status: "scheduled", start_at: iso(-(2 * 60 * 60_000 + SESSION_CHAT_GRACE_MS + 60_000)) };
    expect(isSessionChatActive(stale, "joined", NOW)).toBe(false);
  });
});
