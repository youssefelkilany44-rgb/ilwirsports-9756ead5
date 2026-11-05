// @vitest-environment happy-dom
/**
 * 029 T021 / FR-002, FR-005 — role and invitation boundaries at the session
 * access gate.
 *
 * `src/lib/session-access-gate.ts` is the pure decision layer the session route
 * uses before it renders a join CTA. Its documented invariant is
 * UNKNOWN != DENIED: only real data may deny. These tests pin that invariant
 * for the five roles the spec names, using synthetic ids only.
 */
import { describe, expect, it } from "vitest";
import {
  isPositivelyDenied,
  resolveSessionAccessGate,
  sessionSignInRedirect,
  shouldReturnSessionNotFound,
} from "@/lib/session-access-gate";

const SESSION = "11111111-1111-4111-8111-111111111111";
const INVITE = "synthetic-invite-token";

describe("029 session access gate by role", () => {
  it("sends a signed-out visitor back to the same session with the invite intact", () => {
    expect(sessionSignInRedirect({ sessionId: SESSION, invite: INVITE })).toBe(
      `/sessions/${SESSION}?invite=${encodeURIComponent(INVITE)}`,
    );
    // No invite: clean canonical path, no empty query string.
    expect(sessionSignInRedirect({ sessionId: SESSION, invite: null })).toBe(`/sessions/${SESSION}`);
    expect(sessionSignInRedirect({ sessionId: SESSION, invite: "   " })).toBe(`/sessions/${SESSION}`);
  });

  it("allows the intended invite recipient once the probe returns data", () => {
    const gate = resolveSessionAccessGate({
      isLoading: false,
      isError: false,
      hasData: true,
      inviteRequired: false,
    });
    expect(gate).toBe("ALLOWED");
    expect(isPositivelyDenied(gate)).toBe(false);
  });

  it("allows the session host through the same resolved path", () => {
    // The gate does not special-case host: a host's probe resolves with data
    // and no invite requirement, exactly like any other allowed viewer.
    expect(
      resolveSessionAccessGate({ isLoading: false, isError: false, hasData: true, inviteRequired: false }),
    ).toBe("ALLOWED");
  });

  it("denies an unrelated signed-in user only on real data", () => {
    const gate = resolveSessionAccessGate({
      isLoading: false,
      isError: false,
      hasData: true,
      inviteRequired: true,
    });
    expect(gate).toBe("INVITE_REQUIRED");
    expect(isPositivelyDenied(gate)).toBe(true);
  });

  it("never reads a failed probe as a denial — expired invite or RLS blip is UNKNOWN", () => {
    // An expired invite fails server-side, so the probe settles as an error.
    const expired = resolveSessionAccessGate({
      isLoading: false,
      isError: true,
      hasData: false,
      inviteRequired: false,
    });
    expect(expired).toBe("UNKNOWN");
    expect(isPositivelyDenied(expired)).toBe(false);

    // A settled response with no payload is also unknown, not denied.
    const empty = resolveSessionAccessGate({
      isLoading: false,
      isError: false,
      hasData: false,
      inviteRequired: false,
    });
    expect(empty).toBe("UNKNOWN");
    expect(isPositivelyDenied(empty)).toBe(false);

    // In flight: checking, never denied.
    expect(
      resolveSessionAccessGate({ isLoading: true, isError: false, hasData: false, inviteRequired: false }),
    ).toBe("CHECKING");
  });

  it("does not 404 a hidden session while an invite is still pending redemption", () => {
    // RLS hid the row from the probe, but the invite may still grant access.
    expect(shouldReturnSessionNotFound(false, true)).toBe(false);
    // Genuine miss with no invite is a real 404.
    expect(shouldReturnSessionNotFound(false, false)).toBe(true);
    // An unresolved probe (null) is never a 404.
    expect(shouldReturnSessionNotFound(null, false)).toBe(false);
    expect(shouldReturnSessionNotFound(true, false)).toBe(false);
  });
});
