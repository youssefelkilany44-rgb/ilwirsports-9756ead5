import { describe, it, expect } from "vitest";
import { canJoinPrivateAccess } from "@/lib/session-access";

describe("canJoinPrivateAccess (mirror of join_session SQL gate)", () => {
  it("allows anyone to join an open session", () => {
    expect(
      canJoinPrivateAccess({ access: "open", isHost: false }),
    ).toBe(true);
  });

  it("blocks non-host non-invited users from a private session with no request", () => {
    expect(
      canJoinPrivateAccess({ access: "private", isHost: false }),
    ).toBe(false);
  });

  it("blocks while the access request is still pending", () => {
    expect(
      canJoinPrivateAccess({
        access: "private",
        isHost: false,
        requestStatus: "pending",
      }),
    ).toBe(false);
  });

  it("allows once the host has approved the request", () => {
    expect(
      canJoinPrivateAccess({
        access: "private",
        isHost: false,
        requestStatus: "approved",
      }),
    ).toBe(true);
  });

  it("still blocks after the host rejects the request", () => {
    expect(
      canJoinPrivateAccess({
        access: "private",
        isHost: false,
        requestStatus: "rejected",
      }),
    ).toBe(false);
  });

  it("still blocks after the user cancels their own request", () => {
    expect(
      canJoinPrivateAccess({
        access: "private",
        isHost: false,
        requestStatus: "cancelled",
      }),
    ).toBe(false);
  });

  it("always allows the host of the private session", () => {
    expect(
      canJoinPrivateAccess({ access: "private", isHost: true }),
    ).toBe(true);
  });

  it("allows users with an active invite even without an approval", () => {
    expect(
      canJoinPrivateAccess({
        access: "private",
        isHost: false,
        hasInvite: true,
      }),
    ).toBe(true);
  });
});
