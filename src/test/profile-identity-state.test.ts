import { describe, expect, it } from "vitest";
import { resolveProfileIdentityState } from "@/lib/profile-identity-state";

/**
 * RT-04 — unresolved auth must never manufacture a player identity.
 */
describe("RT-04 · profile identity resolves only on authoritative answers", () => {
  it("slow auth (unconfirmed, no user yet) → pending skeleton", () => {
    expect(
      resolveProfileIdentityState({ authConfirmed: false, userId: null, identityLoading: false }),
    ).toBe("pending");
  });

  it("boot/watchdog timeout without an answer is still pending, not anonymous", () => {
    // The timeouts manufacture "not loading" — authConfirmed stays false.
    expect(
      resolveProfileIdentityState({ authConfirmed: false, userId: null, identityLoading: false }),
    ).not.toBe("signed-out");
  });

  it("confirmed anonymous → signed-out prompt, never a default identity", () => {
    expect(
      resolveProfileIdentityState({ authConfirmed: true, userId: null, identityLoading: false }),
    ).toBe("signed-out");
  });

  it("expired session (confirmed, user cleared) → signed-out", () => {
    expect(
      resolveProfileIdentityState({
        authConfirmed: true,
        userId: undefined,
        identityLoading: false,
      }),
    ).toBe("signed-out");
  });

  it("signed-in but identity query in flight → pending", () => {
    expect(
      resolveProfileIdentityState({ authConfirmed: true, userId: "u1", identityLoading: true }),
    ).toBe("pending");
  });

  it("signed-in with settled identity → ready", () => {
    expect(
      resolveProfileIdentityState({ authConfirmed: true, userId: "u1", identityLoading: false }),
    ).toBe("ready");
  });
});
