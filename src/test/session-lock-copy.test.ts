import { describe, it, expect } from "vitest";
import {
  sessionLockCopy,
  LOCK_REASONS,
  type CommunicationMutation,
} from "@/lib/session-lock-copy";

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

describe("sessionLockCopy — invariance across venue + schedule changes", () => {
  const base = { joins_locked: true, status: "scheduled" as const };

  it("stays locked when the venue changes (venue does not unlock joins)", () => {
    const before = sessionLockCopy({ ...base, venue_id: "v1" } as any);
    const after = sessionLockCopy({ ...base, venue_id: "v2" } as any);
    expect(after.badge).toBe(before.badge);
    expect(after.description).toBe(before.description);
    expect(after.actionDisabledReason).toBe(before.actionDisabledReason);
  });

  it("stays locked across a cross-midnight reschedule", () => {
    const before = sessionLockCopy({
      ...base,
      start_at: "2026-07-04T22:00:00Z",
      end_at: "2026-07-05T00:30:00Z",
    } as any);
    const after = sessionLockCopy({
      ...base,
      start_at: "2026-07-05T23:30:00Z",
      end_at: "2026-07-06T01:00:00Z",
    } as any);
    // reasonFor is a closure — compare structural fields only.
    const strip = ({ reasonFor: _r, ...rest }: any) => rest;
    expect(strip(after)).toEqual(strip(before));
    const mutations: CommunicationMutation[] = ["postNote", "createInvite", "shareInvite"];
    for (const m of mutations) {
      expect(after.reasonFor(m)).toBe(before.reasonFor(m));
    }
  });

  it("unlocking after a reschedule flips eligibility immediately", () => {
    const locked = sessionLockCopy({
      joins_locked: true,
      status: "scheduled",
      start_at: "2026-07-05T23:30:00Z",
    } as any);
    const unlocked = sessionLockCopy({
      joins_locked: false,
      status: "scheduled",
      start_at: "2026-07-05T23:30:00Z",
    } as any);
    expect(locked.isBlocked).toBe(true);
    expect(unlocked.isBlocked).toBe(false);
    expect(unlocked.actionDisabledReason).toBeNull();
  });
});

