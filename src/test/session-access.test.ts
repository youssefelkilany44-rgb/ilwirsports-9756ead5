import { describe, it, expect } from "vitest";
import { evaluateSessionAccess, isPrivateAccessError } from "@/lib/session-access";

describe("evaluateSessionAccess", () => {
  const base = { hostId: "host-1", userId: "user-1", clubId: "club-1" };

  it("blocks unauthenticated users from any session", () => {
    const r = evaluateSessionAccess({
      visibility: "public",
      hostId: "h",
      userId: null,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toBe("unauthenticated");
  });

  it("allows the host into their own private session", () => {
    const r = evaluateSessionAccess({
      ...base,
      visibility: "private",
      userId: "host-1",
    });
    expect(r).toEqual({ allowed: true, reason: "host" });
  });

  it("allows anyone into a public session", () => {
    const r = evaluateSessionAccess({ ...base, visibility: "public" });
    expect(r).toEqual({ allowed: true, reason: "public" });
  });

  it("allows club members into a club-only session", () => {
    const r = evaluateSessionAccess({
      ...base,
      visibility: "club",
      isClubMember: true,
    });
    expect(r).toEqual({ allowed: true, reason: "club" });
  });

  it("blocks non-members from a club-only session", () => {
    const r = evaluateSessionAccess({
      ...base,
      visibility: "club",
      isClubMember: false,
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toBe("invite_required");
  });

  it("blocks private session without invite", () => {
    const r = evaluateSessionAccess({ ...base, visibility: "private" });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason).toBe("invite_required");
  });

  it("allows private session with valid invite", () => {
    const r = evaluateSessionAccess({
      ...base,
      visibility: "private",
      hasInvite: true,
    });
    expect(r).toEqual({ allowed: true, reason: "invite" });
  });

  it("allows any signed-in member into an unlisted session by link", () => {
    // Owner decision (a), 2026-12-07: unlisted is join-by-link for signed-in
    // members; sign-in is the gate (unauthenticated case covered above).
    const r = evaluateSessionAccess({ ...base, visibility: "unlisted" });
    expect(r).toEqual({ allowed: true, reason: "public" });
  });
});

describe("isPrivateAccessError", () => {
  it("matches the SQL invite-required message", () => {
    expect(isPrivateAccessError("This is a private session — an invite is required to join")).toBe(
      true,
    );
  });
  it("matches expired-invite redemption errors", () => {
    expect(isPrivateAccessError("Invalid or expired invite")).toBe(true);
  });
  it("ignores unrelated errors", () => {
    expect(isPrivateAccessError("Network error")).toBe(false);
    expect(isPrivateAccessError(null)).toBe(false);
  });
});
