// 021 T060 / FR-047 (SES-FR-05..08) — characterization of the sessions access rules that must not change.
// These tests pin current behaviour and add no product logic. A failing assertion would be a defect for the
// named deferred spec, recorded in evidence/lane-ver.md, and it must not be fixed in 021.
import { describe, expect, it } from "vitest";
import {
  canJoinPrivateAccess,
  canRedeemInvite,
  evaluateInviteState,
  evaluateSessionAccess,
  getJoinStateCopy,
  isDiscoverableVisibility,
} from "@/lib/session-access";

const HOST = "00000000-0000-4000-8000-0000000000a1";
const MEMBER = "00000000-0000-4000-8000-0000000000a2";

describe("VER sessions — canonical join access", () => {
  it("an unauthenticated visitor is refused before any other rule", () => {
    expect(evaluateSessionAccess({ visibility: "public", hostId: HOST, userId: null })).toEqual({
      allowed: false,
      reason: "unauthenticated",
    });
  });

  it("the host is always allowed, whatever the visibility", () => {
    for (const visibility of ["public", "club", "private", "unlisted"]) {
      expect(evaluateSessionAccess({ visibility, hostId: HOST, userId: HOST }), visibility).toEqual({
        allowed: true,
        reason: "host",
      });
    }
  });

  it("a public session is open to any signed-in user", () => {
    expect(evaluateSessionAccess({ visibility: "public", hostId: HOST, userId: MEMBER })).toEqual({
      allowed: true,
      reason: "public",
    });
  });

  it("a club session needs a club and a membership, and an invite otherwise", () => {
    expect(
      evaluateSessionAccess({ visibility: "club", hostId: HOST, userId: MEMBER, clubId: "c1", isClubMember: true }),
    ).toEqual({ allowed: true, reason: "club" });
    // A club session without a club id does not grant club access, even for a member flag.
    expect(
      evaluateSessionAccess({ visibility: "club", hostId: HOST, userId: MEMBER, clubId: null, isClubMember: true }),
    ).toEqual({ allowed: false, reason: "invite_required" });
    expect(
      evaluateSessionAccess({ visibility: "club", hostId: HOST, userId: MEMBER, clubId: "c1", isClubMember: false }),
    ).toEqual({ allowed: false, reason: "invite_required" });
  });

  it("a private session needs an invite", () => {
    expect(evaluateSessionAccess({ visibility: "private", hostId: HOST, userId: MEMBER })).toEqual({
      allowed: false,
      reason: "invite_required",
    });
    expect(evaluateSessionAccess({ visibility: "private", hostId: HOST, userId: MEMBER, hasInvite: true })).toEqual({
      allowed: true,
      reason: "invite",
    });
  });

  it("an unlisted session admits any signed-in member by link", () => {
    // Owner decision (a), 2026-12-07: the link is the distribution, sign-in
    // is the gate; no invite needed. Discovery feeds still exclude unlisted.
    expect(evaluateSessionAccess({ visibility: "unlisted", hostId: HOST, userId: MEMBER })).toEqual({
      allowed: true,
      reason: "public",
    });
  });

  it("an empty visibility is read as public", () => {
    expect(evaluateSessionAccess({ visibility: null, hostId: HOST, userId: MEMBER }).allowed).toBe(true);
  });
});

describe("VER sessions — private access gate", () => {
  it("an open session never needs approval", () => {
    expect(canJoinPrivateAccess({ access: "open", isHost: false })).toBe(true);
  });

  it("a private session admits the host and an invite holder", () => {
    expect(canJoinPrivateAccess({ access: "private", isHost: true })).toBe(true);
    expect(canJoinPrivateAccess({ access: "private", isHost: false, hasInvite: true })).toBe(true);
  });

  it("only an approved request admits a private-session requester; pending, rejected and cancelled do not", () => {
    expect(canJoinPrivateAccess({ access: "private", isHost: false, requestStatus: "approved" })).toBe(true);
    for (const requestStatus of ["pending", "rejected", "cancelled", null, undefined] as const) {
      expect(canJoinPrivateAccess({ access: "private", isHost: false, requestStatus }), String(requestStatus)).toBe(false);
    }
  });
});

describe("VER sessions — invite lifecycle", () => {
  const now = new Date("2026-10-18T12:00:00Z");

  it("a revoked invite is revoked even if it has not expired", () => {
    expect(
      evaluateInviteState({ revoked_at: "2026-10-17T00:00:00Z", expires_at: "2026-12-01T00:00:00Z" }, now),
    ).toBe("revoked");
  });

  it("an invite is expired at its expiry instant, not after", () => {
    expect(evaluateInviteState({ expires_at: "2026-10-18T12:00:00Z" }, now)).toBe("expired");
    expect(evaluateInviteState({ expires_at: "2026-10-18T12:00:01Z" }, now)).toBe("active");
  });

  it("an invite with no expiry stays active until revoked", () => {
    expect(evaluateInviteState({ expires_at: null }, now)).toBe("active");
    expect(canRedeemInvite({ expires_at: null }, now)).toBe(true);
    expect(canRedeemInvite({ revoked_at: "2026-10-17T00:00:00Z" }, now)).toBe(false);
  });
});

describe("VER sessions — discovery and join-state copy", () => {
  it("only public and club sessions are discoverable; a null visibility counts as public", () => {
    expect(isDiscoverableVisibility("public")).toBe(true);
    expect(isDiscoverableVisibility("club")).toBe(true);
    expect(isDiscoverableVisibility(null)).toBe(true);
    expect(isDiscoverableVisibility("private")).toBe(false);
    expect(isDiscoverableVisibility("unlisted")).toBe(false);
  });

  it("a host sees the host copy and an open free session says it joins instantly", () => {
    expect(getJoinStateCopy({ access: "open", isHost: true, isMember: false, paid: false })).toEqual({
      title: "sd.join.host",
      tone: "emerald",
    });
    expect(getJoinStateCopy({ access: "open", isHost: false, isMember: false, paid: false })).toEqual({
      title: "sd.join.openFree",
      tone: "emerald",
    });
  });

  it("a paid member without a verified receipt is asked for one, not shown as in", () => {
    expect(getJoinStateCopy({ access: "open", isHost: false, isMember: true, paid: true, paymentVerified: false })).toEqual({
      title: "sd.join.memberPaid",
      tone: "gold",
    });
  });

  it("a private request reads its own state, and an approved paid request still needs a receipt", () => {
    expect(getJoinStateCopy({ access: "private", isHost: false, isMember: false, paid: false, requestStatus: "pending" }).title)
      .toBe("sd.join.reqPending");
    expect(getJoinStateCopy({ access: "private", isHost: false, isMember: false, paid: false, requestStatus: "rejected" }).tone)
      .toBe("rose");
    expect(getJoinStateCopy({ access: "private", isHost: false, isMember: false, paid: true, requestStatus: "approved", paymentVerified: false }).title)
      .toBe("sd.join.approvedPaid");
  });
});
