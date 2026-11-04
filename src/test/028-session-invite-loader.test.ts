import { describe, expect, it } from "vitest";
import { shouldReturnSessionNotFound } from "@/lib/session-access-gate";

describe("session loader and unredeemed link invitations", () => {
  it("allows the page to redeem an invite after an RLS-hidden probe", () => {
    expect(shouldReturnSessionNotFound(false, true)).toBe(false);
  });

  it("still returns not found for a definitive miss without an invite", () => {
    expect(shouldReturnSessionNotFound(false, false)).toBe(true);
  });

  it("does not treat a successful or inconclusive probe as a missing session", () => {
    expect(shouldReturnSessionNotFound(true, false)).toBe(false);
    expect(shouldReturnSessionNotFound(null, false)).toBe(false);
  });
});
