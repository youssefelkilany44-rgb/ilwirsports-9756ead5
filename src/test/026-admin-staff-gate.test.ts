/**
 * Workstream 0 (2026-10-29) — the admin staff gate.
 *
 * The gate runs on the /admin layout, which the owner navigates dozens of times
 * per session. Before this, every hover preloaded the route (router.tsx sets
 * `defaultPreload: "intent"` with `defaultPreloadStaleTime: 0`), every preload
 * re-ran the gate's server fn, and a single 8 s miss parked the /admin match in
 * error — after which every tab click re-rendered "Admin unavailable — admin
 * staff check timed out after 8000ms". The console looked dead.
 *
 * These tests pin the three behaviours that stop that: a fresh cache spends no
 * network, an expired cache spends exactly one call, and a timeout falls back
 * to the last known answer instead of blanking the console.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  STAFF_GATE_TTL_MS,
  clearStaffGate,
  ensureStaffAccess,
  readStaffGate,
  writeStaffGate,
} from "@/lib/admin-staff-gate";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  clearStaffGate();
  vi.useRealTimers();
});

describe("staff gate cache", () => {
  it("returns a fresh answer without calling the server", async () => {
    writeStaffGate(USER, true);
    const check = vi.fn(async () => ({ isStaff: false }));

    await expect(ensureStaffAccess({ userId: USER, check })).resolves.toBe(true);
    expect(check).not.toHaveBeenCalled();
  });

  it("calls the server once when the cache has expired", async () => {
    writeStaffGate(USER, false);
    const check = vi.fn(async () => ({ isStaff: true }));

    await expect(
      ensureStaffAccess({ userId: USER, check, now: () => Date.now() + STAFF_GATE_TTL_MS + 1 }),
    ).resolves.toBe(true);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("never answers one user from another user's cache", async () => {
    writeStaffGate(USER, true);
    const check = vi.fn(async () => ({ isStaff: false }));

    await expect(ensureStaffAccess({ userId: OTHER, check })).resolves.toBe(false);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("falls back to the last known answer when the check times out", async () => {
    writeStaffGate(USER, true);
    const check = vi.fn(() => new Promise<{ isStaff: boolean }>(() => {}));

    await expect(
      ensureStaffAccess({
        userId: USER,
        check,
        now: () => Date.now() + STAFF_GATE_TTL_MS + 1,
        timeoutMs: 5,
      }),
    ).resolves.toBe(true);
  });

  it("retries once, then refuses when there is nothing cached", async () => {
    const check = vi.fn(() => new Promise<{ isStaff: boolean }>(() => {}));

    await expect(ensureStaffAccess({ userId: USER, check, timeoutMs: 5 })).rejects.toThrow(
      /couldn't verify admin access/i,
    );
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("does not retry a real refusal — only a timeout", async () => {
    const check = vi.fn(async () => {
      throw new Error("Unauthorized: Invalid token");
    });

    await expect(ensureStaffAccess({ userId: USER, check, timeoutMs: 5 })).rejects.toThrow(
      /Invalid token/,
    );
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("keeps the answer until the TTL, then drops it", () => {
    const at = 1_000_000;
    writeStaffGate(USER, true, at);

    expect(readStaffGate(USER, at + STAFF_GATE_TTL_MS - 1)).toBe(true);
    expect(readStaffGate(USER, at + STAFF_GATE_TTL_MS)).toBeNull();
  });
});
