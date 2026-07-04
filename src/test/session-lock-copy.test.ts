import { describe, it, expect } from "vitest";
import { sessionLockCopy } from "@/lib/session-lock-copy";

describe("sessionLockCopy — unified lock/cancel messaging", () => {
  it("returns non-blocking copy when session is open", () => {
    const c = sessionLockCopy({ joins_locked: false, status: "scheduled" });
    expect(c.isBlocked).toBe(false);
    expect(c.isLocked).toBe(false);
    expect(c.isCancelled).toBe(false);
    expect(c.actionDisabledReason).toBeNull();
  });

  it("treats cancelled sessions as blocked regardless of joins_locked", () => {
    const c = sessionLockCopy({ joins_locked: false, status: "cancelled" });
    expect(c.isBlocked).toBe(true);
    expect(c.isCancelled).toBe(true);
    expect(c.badge).toBe("Session cancelled");
    expect(c.actionDisabledReason).toMatch(/cancel/i);
  });

  it("cancellation takes precedence over lock", () => {
    const c = sessionLockCopy({ joins_locked: true, status: "cancelled" });
    expect(c.isCancelled).toBe(true);
    expect(c.isLocked).toBe(false);
  });

  it("returns host-specific copy when host views a locked session", () => {
    const c = sessionLockCopy({ joins_locked: true, status: "scheduled" }, "host");
    expect(c.isLocked).toBe(true);
    expect(c.description).toMatch(/reopen/i);
  });

  it("returns player-facing copy when a player views a locked session", () => {
    const c = sessionLockCopy({ joins_locked: true, status: "scheduled" }, "player");
    expect(c.isLocked).toBe(true);
    expect(c.description).toMatch(/host has closed/i);
  });

  it("actionDisabledReason on a locked session matches the server error", () => {
    // Must mirror the throw string in sendSessionPlayerUpdate for parity.
    const c = sessionLockCopy({ joins_locked: true, status: "scheduled" });
    expect(c.actionDisabledReason).toBe(
      "Session is locked — reopen to post a player note",
    );
  });
});
