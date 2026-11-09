/**
 * 023 — a joined player who did not scan in may review as a MEMBER. The pure mirror of the database
 * decision: joined -> member; attended with the QR stamp -> verified; everything else stays refused.
 */
import { describe, expect, it } from "vitest";
import {
  reviewEligibility,
  reviewRefusalMessage,
  reviewRpcFor,
} from "@/lib/session-reviews.functions";

const NOW = Date.parse("2026-10-23T12:00:00.000Z");
const ENDED = "2026-10-22T10:00:00.000Z";
const DAY = 24 * 60 * 60 * 1000;

const base = {
  isHost: false,
  endAt: ENDED,
  participantStatus: null as string | null,
  attendedAt: null as string | null,
  alreadyReviewed: false,
  now: NOW,
};

describe("reviewEligibility: a joined player who did not scan in reviews as a member", () => {
  it("is eligible as a member when the status is joined", () => {
    expect(reviewEligibility({ ...base, participantStatus: "joined" })).toEqual({
      canReview: true,
      alreadyReviewed: false,
      reason: null,
      kind: "member",
    });
  });

  it("does not need an attendance stamp for a member review", () => {
    expect(
      reviewEligibility({ ...base, participantStatus: "joined", attendedAt: null }),
    ).toMatchObject({
      canReview: true,
      kind: "member",
    });
  });

  it("keeps the 14-day window for members: last moment of day 14 is allowed", () => {
    const day14 = Date.parse(ENDED) + 14 * DAY;
    expect(reviewEligibility({ ...base, participantStatus: "joined", now: day14 })).toMatchObject({
      canReview: true,
      kind: "member",
    });
  });

  it("keeps the 14-day window for members: day 15 is refused as window closed", () => {
    const day15 = Date.parse(ENDED) + 15 * DAY;
    expect(reviewEligibility({ ...base, participantStatus: "joined", now: day15 })).toMatchObject({
      canReview: false,
      kind: null,
      reason: "review_window_closed",
    });
  });

  it("refuses a joined player before the session has ended", () => {
    expect(
      reviewEligibility({
        ...base,
        participantStatus: "joined",
        endAt: "2026-10-24T10:00:00.000Z",
      }),
    ).toMatchObject({ canReview: false, kind: null, reason: "session_not_ended" });
  });

  it("refuses a joined host their own session", () => {
    expect(reviewEligibility({ ...base, isHost: true, participantStatus: "joined" })).toMatchObject(
      {
        canReview: false,
        kind: null,
        reason: "host_cannot_review_own_session",
      },
    );
  });

  it("reports an existing review before any member rule", () => {
    expect(
      reviewEligibility({ ...base, participantStatus: "joined", alreadyReviewed: true }),
    ).toMatchObject({
      canReview: false,
      alreadyReviewed: true,
      kind: null,
      reason: "already_reviewed",
    });
  });
});

describe("reviewEligibility: verified reviews are unchanged", () => {
  it("a player who checked in with QR (attended + stamp) is verified", () => {
    expect(
      reviewEligibility({
        ...base,
        participantStatus: "attended",
        attendedAt: "2026-10-22T09:55:00.000Z",
      }),
    ).toEqual({ canReview: true, alreadyReviewed: false, reason: null, kind: "verified" });
  });

  it("attended without the QR stamp may leave unverified feedback, never a verified review", () => {
    expect(
      reviewEligibility({ ...base, participantStatus: "attended", attendedAt: null }),
    ).toMatchObject({
      canReview: true,
      kind: "member",
      reason: null,
    });
  });
});

describe("reviewEligibility: nonparticipants may leave unverified moderated feedback", () => {
  it.each(["waitlist", "left", "kicked", null] as Array<string | null>)(
    "allows feedback without attendance claims for status %s",
    (status) => {
      expect(reviewEligibility({ ...base, participantStatus: status })).toMatchObject({
        canReview: true,
        kind: "member",
        reason: null,
      });
    },
  );
  it("refuses cancelled sessions even after their end", () => {
    expect(reviewEligibility({ ...base, sessionStatus: "cancelled" })).toMatchObject({ canReview: false, reason: "session_cancelled" });
  });
});

describe("reviewRpcFor: the app calls the RPC that matches the viewer's kind", () => {
  it("routes a verified viewer to the QR-verified RPC", () => {
    expect(reviewRpcFor("verified")).toBe("submit_session_review");
  });

  it("routes a joined-only viewer to the member RPC", () => {
    expect(reviewRpcFor("member")).toBe("submit_member_session_review");
  });
});

describe("refusal copy for the member rule", () => {
  it("tells a not-yet-checked-in player how to get in", () => {
    expect(reviewRefusalMessage("qr_verified_attendance_required")).toBe(
      "Join the session and review it after it ends, or check in with the QR code.",
    );
  });

  it("maps the RPC's participant refusal to a plain sentence", () => {
    const msg = reviewRefusalMessage("session_participant_required");
    expect(msg).not.toMatch(/_/);
    expect(msg).toMatch(/join/i);
  });
});
