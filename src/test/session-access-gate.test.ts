import { describe, it, expect } from "vitest";
import {
  resolveSessionAccessGate,
  sessionSignInRedirect,
  isPositivelyDenied,
  type SessionAccessGate,
} from "@/lib/session-access-gate";

describe("sessionSignInRedirect (T084 deep link)", () => {
  const sessionId = "3f1c9b6e-1f4d-4a2b-9c8e-7d5a6b4c3e21";

  it("preserves the canonical session path", () => {
    expect(sessionSignInRedirect({ sessionId })).toBe(`/sessions/${sessionId}`);
  });

  it("preserves the invite token through sign-in and return", () => {
    expect(sessionSignInRedirect({ sessionId, invite: "abc12345def" })).toBe(
      `/sessions/${sessionId}?invite=abc12345def`,
    );
  });

  it("encodes invite tokens so the redirect survives a query string round trip", () => {
    const redirect = sessionSignInRedirect({ sessionId, invite: "a b&c=d?e" });
    expect(redirect).toBe(`/sessions/${sessionId}?invite=a%20b%26c%3Dd%3Fe`);
    // Round trip: parsing the redirect back must return the original token.
    const parsed = new URLSearchParams(redirect.split("?")[1]);
    expect(parsed.get("invite")).toBe("a b&c=d?e");
  });

  it("treats null / undefined / blank invites as no invite", () => {
    expect(sessionSignInRedirect({ sessionId, invite: null })).toBe(`/sessions/${sessionId}`);
    expect(sessionSignInRedirect({ sessionId, invite: undefined })).toBe(`/sessions/${sessionId}`);
    expect(sessionSignInRedirect({ sessionId, invite: "   " })).toBe(`/sessions/${sessionId}`);
  });

  it("never returns an off-site or absolute redirect", () => {
    const redirect = sessionSignInRedirect({ sessionId, invite: "https://evil.example/x" });
    expect(redirect.startsWith(`/sessions/${sessionId}`)).toBe(true);
    expect(redirect).not.toContain("//evil.example");
  });
});

describe("resolveSessionAccessGate (T085 UNKNOWN != DENIED)", () => {
  it("denies only when the probe returned data saying so", () => {
    expect(
      resolveSessionAccessGate({
        isLoading: false,
        isError: false,
        hasData: true,
        inviteRequired: true,
      }),
    ).toBe<SessionAccessGate>("INVITE_REQUIRED");
  });

  it("allows when the probe returned data and access is fine", () => {
    expect(
      resolveSessionAccessGate({
        isLoading: false,
        isError: false,
        hasData: true,
        inviteRequired: false,
      }),
    ).toBe<SessionAccessGate>("ALLOWED");
  });

  it("reports CHECKING while the probe is in flight with nothing yet", () => {
    expect(
      resolveSessionAccessGate({
        isLoading: true,
        isError: false,
        hasData: false,
        inviteRequired: true,
      }),
    ).toBe<SessionAccessGate>("CHECKING");
  });

  it("reports UNKNOWN when the probe failed — the regression this test exists for", () => {
    // The old route computed hasInvite as `accessState?.hasInvite ?? false`,
    // so an errored access query rendered a hard "Invite required" denial.
    expect(
      resolveSessionAccessGate({
        isLoading: false,
        isError: true,
        hasData: false,
        inviteRequired: true,
      }),
    ).toBe<SessionAccessGate>("UNKNOWN");
  });

  it("reports UNKNOWN when the probe settled with no data and no error", () => {
    expect(
      resolveSessionAccessGate({
        isLoading: false,
        isError: false,
        hasData: false,
        inviteRequired: true,
      }),
    ).toBe<SessionAccessGate>("UNKNOWN");
  });

  it("prefers real data over a concurrent refetch error (stale data still denies honestly)", () => {
    expect(
      resolveSessionAccessGate({
        isLoading: true,
        isError: true,
        hasData: true,
        inviteRequired: true,
      }),
    ).toBe<SessionAccessGate>("INVITE_REQUIRED");
  });

  it("negative control: INVITE_REQUIRED is unreachable without data (all 8 combinations)", () => {
    const bools = [true, false];
    let checked = 0;
    for (const isLoading of bools) {
      for (const isError of bools) {
        for (const inviteRequired of bools) {
          const gate = resolveSessionAccessGate({
            isLoading,
            isError,
            hasData: false,
            inviteRequired,
          });
          checked += 1;
          expect(gate).not.toBe("INVITE_REQUIRED");
          expect(isPositivelyDenied(gate)).toBe(false);
          expect(["CHECKING", "UNKNOWN"]).toContain(gate);
        }
      }
    }
    expect(checked).toBe(8);
  });

  it("isPositivelyDenied is true for exactly one gate", () => {
    const gates: SessionAccessGate[] = ["ALLOWED", "INVITE_REQUIRED", "CHECKING", "UNKNOWN"];
    expect(gates.filter(isPositivelyDenied)).toEqual(["INVITE_REQUIRED"]);
  });
});
