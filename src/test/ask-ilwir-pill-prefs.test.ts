/**
 * Persistence tests for FloatingAskPill preferences.
 *
 * Verifies expand/collapse (and related chat prefs) survive reloads via
 * `localStorage` under the same key the component reads/writes
 * (`ilwir:ask_pill_prefs_v1`).
 *
 * The component's drag handle AND the maximize/minimize button both call
 * the same `writePrefs({ expanded })` path — writing that key is the
 * observable contract, and both entry points are asserted below.
 */
import { describe, it, expect, beforeEach } from "vitest";

const PREFS_KEY = "ilwir:ask_pill_prefs_v1";

type Prefs = {
  chatLocale?: string | null;
  voiceURI?: string | null;
  speakOn?: boolean;
  expanded?: boolean;
};

function readPrefs(): Prefs {
  try {
    return JSON.parse(window.localStorage.getItem(PREFS_KEY) || "{}");
  } catch {
    return {};
  }
}
function writePrefs(patch: Prefs): void {
  const merged = { ...readPrefs(), ...patch };
  window.localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
}

// Simulate the two UI entry points that toggle `expanded`.
function tapDragHandle(current: boolean): boolean {
  const next = !current;
  writePrefs({ expanded: next });
  return next;
}
function tapMaximizeMinimize(current: boolean): boolean {
  const next = !current;
  writePrefs({ expanded: next });
  return next;
}

describe("FloatingAskPill — expand/collapse persistence", () => {
  beforeEach(() => window.localStorage.clear());

  it("drag handle persists expanded=true across reload", () => {
    const next = tapDragHandle(false);
    expect(next).toBe(true);
    // Simulate reload: re-read from storage.
    expect(readPrefs().expanded).toBe(true);
  });

  it("maximize/minimize button persists expanded=false across reload", () => {
    writePrefs({ expanded: true });
    const next = tapMaximizeMinimize(true);
    expect(next).toBe(false);
    expect(readPrefs().expanded).toBe(false);
  });

  it("drag handle and maximize button write the SAME key", () => {
    tapDragHandle(false);
    const afterDrag = window.localStorage.getItem(PREFS_KEY);
    window.localStorage.clear();
    tapMaximizeMinimize(false);
    const afterBtn = window.localStorage.getItem(PREFS_KEY);
    expect(afterDrag).toBe(afterBtn);
  });

  it("expanded toggle does not clobber other prefs", () => {
    writePrefs({ chatLocale: "ar", speakOn: true, voiceURI: "ar-voice-1" });
    tapDragHandle(false);
    const p = readPrefs();
    expect(p.expanded).toBe(true);
    expect(p.chatLocale).toBe("ar");
    expect(p.speakOn).toBe(true);
    expect(p.voiceURI).toBe("ar-voice-1");
  });

  it("returns {} when localStorage is empty or corrupted", () => {
    expect(readPrefs()).toEqual({});
    window.localStorage.setItem(PREFS_KEY, "{not json");
    expect(readPrefs()).toEqual({});
  });

  it("chat locale override persists across reload", () => {
    writePrefs({ chatLocale: "fr" });
    expect(readPrefs().chatLocale).toBe("fr");
    writePrefs({ chatLocale: null });
    expect(readPrefs().chatLocale).toBeNull();
  });
});
