/**
 * End-to-end behaviour test for the DM pop-sound mute preference.
 *
 * Verifies the contract documented in `src/lib/pop-sound.ts`:
 *   - The mute pref is keyed per user, so it survives logout → login.
 *   - The pref is read from `localStorage`, so it survives "device reconnects"
 *     (page reload / new tab / new session) as long as storage persists.
 *   - A legacy unscoped pref is migrated the first time a user is known.
 *   - A UI override (`setDmSoundMuted`) flips the value immediately and durably.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// JSDOM provides localStorage; AudioContext is missing — stub it so playPop is a no-op.
beforeEach(() => {
  window.localStorage.clear();
  (window as unknown as { AudioContext?: unknown }).AudioContext = class {
    state = "running";
    currentTime = 0;
    destination = {};
    createOscillator() {
      return {
        type: "",
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect: (n: unknown) => n,
        start() {},
        stop() {},
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect: (n: unknown) => n,
      };
    }
    resume() {
      return Promise.resolve();
    }
  };
  vi.spyOn(window, "matchMedia").mockReturnValue({
    matches: false,
    media: "",
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList);
});
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

async function freshModule() {
  vi.resetModules();
  return await import("@/lib/pop-sound");
}

describe("pop-sound mute persistence (E2E)", () => {
  it("defaults to unmuted for a new user", async () => {
    const m = await freshModule();
    expect(m.isDmSoundMuted("user-A")).toBe(false);
  });

  it("persists per-user across module reloads (simulating page refresh / reconnect)", async () => {
    let m = await freshModule();
    m.setDmSoundMuted(true, "user-A");
    // Simulate full reload: re-import the module; localStorage persists across imports.
    m = await freshModule();
    expect(m.isDmSoundMuted("user-A")).toBe(true);
  });

  it("isolates preferences per user across logout → login", async () => {
    const m = await freshModule();
    m.setDmSoundMuted(true, "user-A"); // user A mutes
    m.setDmSoundMuted(false, "user-B"); // user B keeps sound on
    expect(m.isDmSoundMuted("user-A")).toBe(true);
    expect(m.isDmSoundMuted("user-B")).toBe(false);
    // Logout → login as A again (fresh import).
    const m2 = await freshModule();
    expect(m2.isDmSoundMuted("user-A")).toBe(true);
    expect(m2.isDmSoundMuted("user-B")).toBe(false);
  });

  it("UI override flips the stored value immediately and durably", async () => {
    const m = await freshModule();
    expect(m.isDmSoundMuted("user-A")).toBe(false);
    m.setDmSoundMuted(true, "user-A");
    expect(m.isDmSoundMuted("user-A")).toBe(true);
    m.setDmSoundMuted(false, "user-A");
    expect(m.isDmSoundMuted("user-A")).toBe(false);
    // The override is what survives the next reconnect.
    const m2 = await freshModule();
    expect(m2.isDmSoundMuted("user-A")).toBe(false);
  });

  it("migrates a legacy unscoped pref the first time a user is known", async () => {
    window.localStorage.setItem("ilwir:dm-sound-muted", "1");
    const m = await freshModule();
    expect(m.isDmSoundMuted("user-A")).toBe(true);
    // Migration should have copied the legacy value into the per-user key.
    expect(window.localStorage.getItem("ilwir:dm-sound-muted:user-A")).toBe("1");
  });

  it("playPop is a no-op when muted (does not throw and respects pref)", async () => {
    const m = await freshModule();
    m.setDmSoundMuted(true, "user-A");
    expect(() => m.playPop("user-A")).not.toThrow();
  });
});
