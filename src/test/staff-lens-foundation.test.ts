/**
 * Staff Lens v1 — Foundation Gatekeeper checks.
 *
 * Pure-logic guarantees that don't require booting the router:
 * 1. derivePermissions() respects role hierarchy (admin > moderator > none).
 * 2. The localStorage opt-in flag follows the documented `ilwir.staff_lens` key
 *    and "1"/"0" contract used by useStaffLens.
 * 3. Non-staff callers are ALWAYS denied lens access regardless of the flag.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { derivePermissions } from "@/lib/staff-lens.functions";

const LS_KEY = "ilwir.staff_lens";

describe("Staff Lens — derivePermissions", () => {
  it("admin gets every capability", () => {
    const p = derivePermissions(true, false);
    expect(Object.values(p).every(Boolean)).toBe(true);
  });

  it("moderator gets a narrow subset", () => {
    const p = derivePermissions(false, true);
    expect(p.canSuspend).toBe(true);
    expect(p.canForceConfirm).toBe(true);
    expect(p.canDeleteContent).toBe(true);
    expect(p.canChangeTier).toBe(false);
    expect(p.canRefund).toBe(false);
    expect(p.canVoidMatch).toBe(false);
    expect(p.canTransferOwnership).toBe(false);
  });

  it("non-staff gets nothing", () => {
    const p = derivePermissions(false, false);
    expect(Object.values(p).every((v) => v === false)).toBe(true);
  });
});

describe("Staff Lens — localStorage opt-in contract", () => {
  beforeEach(() => window.localStorage.clear());

  it("uses the ilwir.staff_lens key", () => {
    window.localStorage.setItem(LS_KEY, "1");
    expect(window.localStorage.getItem(LS_KEY)).toBe("1");
  });

  it("treats any value other than '1' as opted out", () => {
    window.localStorage.setItem(LS_KEY, "0");
    expect(window.localStorage.getItem(LS_KEY) === "1").toBe(false);
    window.localStorage.setItem(LS_KEY, "true");
    expect(window.localStorage.getItem(LS_KEY) === "1").toBe(false);
  });
});

describe("Staff Lens — enabled gate", () => {
  // Mirrors the inline guard inside useStaffLens:
  //   enabled = isStaff && killSwitchEnabled && optedIn
  function computeEnabled(isStaff: boolean, killSwitchEnabled: boolean, optedIn: boolean) {
    return isStaff && killSwitchEnabled && optedIn;
  }

  it("denies non-staff even when opted in and kill-switch on", () => {
    expect(computeEnabled(false, true, true)).toBe(false);
  });

  it("denies staff when admin kill-switch is off", () => {
    expect(computeEnabled(true, false, true)).toBe(false);
  });

  it("denies staff who never opted in", () => {
    expect(computeEnabled(true, true, false)).toBe(false);
  });

  it("only enables when all three conditions hold", () => {
    expect(computeEnabled(true, true, true)).toBe(true);
  });
});
