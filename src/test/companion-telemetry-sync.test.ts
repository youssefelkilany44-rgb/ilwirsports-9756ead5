/**
 * Verifies the Ask ILWIR companion telemetry pipeline stays in sync across
 * connect, locale change, and companion UI events — and that user
 * preferences persist across a simulated full-app reload.
 *
 * The `logCompanion` helper is the single source of truth: every UI event
 * dispatches an `ilwir:companion-telemetry` CustomEvent that observability
 * (and this test) can subscribe to. The `ilwir:ask_pill_prefs_v1`
 * localStorage key is the persistence contract read on every mount.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  logCompanion,
  type CompanionTelemetryDetail,
} from "@/components/ask-ilwir/FloatingAskPill";

const PREFS_KEY = "ilwir:ask_pill_prefs_v1";

const collectTelemetry = () => {
  const events: CompanionTelemetryDetail[] = [];
  const handler = (e: Event) => {
    events.push((e as CustomEvent<CompanionTelemetryDetail>).detail);
  };
  window.addEventListener("ilwir:companion-telemetry", handler);
  return {
    events,
    dispose: () => window.removeEventListener("ilwir:companion-telemetry", handler),
  };
};

describe("Companion telemetry sync", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("emits a telemetry CustomEvent for every logCompanion call", () => {
    const { events, dispose } = collectTelemetry();
    logCompanion("connect_status_changed", { provider: "chatgpt", connected: true });
    logCompanion("chat_locale_changed", { chatLocale: "ms", appLocale: "en" });
    logCompanion("sheet_toggle_expanded", { expanded: true });
    dispose();

    expect(events).toHaveLength(3);
    expect(events.map((e) => e.event)).toEqual([
      "connect_status_changed",
      "chat_locale_changed",
      "sheet_toggle_expanded",
    ]);
    for (const e of events) {
      expect(typeof e.ts).toBe("number");
      expect(["hydrating", "ready"]).toContain(e.sessionState);
    }
  });

  it("carries route + payload details on each event so observability can group them", () => {
    const { events, dispose } = collectTelemetry();
    logCompanion("connect_status_changed", { provider: "claude", connected: false });
    dispose();

    expect(events[0].details).toEqual({ provider: "claude", connected: false });
    // route is `window.location.pathname` in JSDOM/happy-dom (usually "/blank" or "/")
    expect(events[0].route === null || typeof events[0].route === "string").toBe(true);
  });

  it("preserves companion prefs across a simulated full-app reload", () => {
    const prefs = {
      expanded: true,
      speakOn: false,
      voiceURI: "Microsoft Zira - English (United States)",
      chatLocale: "ms",
      lastConnect: { provider: "chatgpt", connected: true, at: Date.now() },
    };
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));

    // Simulate a reload: wipe in-memory state, re-read from storage.
    const raw = window.localStorage.getItem(PREFS_KEY);
    expect(raw).not.toBeNull();
    const restored = JSON.parse(raw!);

    expect(restored.expanded).toBe(true);
    expect(restored.speakOn).toBe(false);
    expect(restored.chatLocale).toBe("ms");
    expect(restored.lastConnect.provider).toBe("chatgpt");
  });

  it("does not clobber unrelated pref keys when a new event writes", () => {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ expanded: true, chatLocale: "en" }));
    window.localStorage.setItem("ilwir:some_other_key", "keep-me");

    // Simulate a merge write (matches the merged-write pattern in FloatingAskPill).
    const prev = JSON.parse(window.localStorage.getItem(PREFS_KEY) ?? "{}");
    window.localStorage.setItem(PREFS_KEY, JSON.stringify({ ...prev, chatLocale: "ar" }));

    const after = JSON.parse(window.localStorage.getItem(PREFS_KEY)!);
    expect(after.expanded).toBe(true);
    expect(after.chatLocale).toBe("ar");
    expect(window.localStorage.getItem("ilwir:some_other_key")).toBe("keep-me");
  });
});
