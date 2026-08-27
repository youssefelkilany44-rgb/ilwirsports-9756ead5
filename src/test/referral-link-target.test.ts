/**
 * The owner's report: "the invite link should be automatically detected with
 * the current session that is hosted or joined... this one is using an old
 * session." It was — getLatestReferralLink returned the most recent row in
 * player_shares, i.e. the last session SHARED, which for anyone who has
 * shared more than once is a finished game.
 */
import { describe, expect, it } from "vitest";
import { pickReferralTarget, type PastShare, type UpcomingSession } from "@/lib/referral-link-target";

const hosted: UpcomingSession = {
  sessionId: "s-hosted",
  slug: "friday-futsal",
  title: "Friday Night Futsal 5v5",
  startAt: "2026-09-04T12:00:00.000Z",
};
const joinedSooner: UpcomingSession = {
  sessionId: "s-joined",
  slug: "wed-padel",
  title: "Wednesday Padel",
  startAt: "2026-09-02T12:00:00.000Z",
};
const joinedLater: UpcomingSession = { ...joinedSooner, startAt: "2026-09-09T12:00:00.000Z" };

const stale: PastShare = {
  token: "old-token",
  sessionId: "s-old",
  slug: "may-futsal",
  title: "Friday Night Futsal 5v5",
  mood: "squad",
};

describe("pickReferralTarget", () => {
  it("prefers an upcoming session over a months-old share", () => {
    const t = pickReferralTarget({
      hosted,
      joined: null,
      tokenForUpcoming: () => "live-token",
      latestShare: stale,
    });
    expect(t.sessionId).toBe("s-hosted");
    expect(t.token).toBe("live-token");
    expect(t.source).toBe("upcoming_hosted");
    expect(t.needsShare).toBe(false);
  });

  it("takes the soonest session when a joined one lands first", () => {
    const t = pickReferralTarget({
      hosted,
      joined: joinedSooner,
      tokenForUpcoming: () => "tok",
      latestShare: stale,
    });
    expect(t.sessionId).toBe("s-joined");
    expect(t.source).toBe("upcoming_joined");
  });

  it("hosting wins when the user is also playing later", () => {
    const t = pickReferralTarget({
      hosted,
      joined: joinedLater,
      tokenForUpcoming: () => "tok",
      latestShare: null,
    });
    expect(t.sessionId).toBe("s-hosted");
  });

  it("never invents a token — it asks for a real share instead", () => {
    // Minting one would award XP and inflate the share count for a share
    // that never happened.
    const t = pickReferralTarget({
      hosted,
      joined: null,
      tokenForUpcoming: () => null,
      latestShare: stale,
    });
    expect(t.token).toBeNull();
    expect(t.needsShare).toBe(true);
    expect(t.sessionId).toBe("s-hosted");
    // ...and it does NOT quietly serve the stale token in its place.
    expect(t.token).not.toBe("old-token");
  });

  it("falls back to the last share only when nothing is upcoming, and labels it", () => {
    const t = pickReferralTarget({ hosted: null, joined: null, latestShare: stale });
    expect(t.token).toBe("old-token");
    expect(t.source).toBe("past_share");
    expect(t.needsShare).toBe(false);
  });

  it("returns an empty target for a user who has done neither", () => {
    const t = pickReferralTarget({ hosted: null, joined: null, latestShare: null });
    expect(t).toMatchObject({ token: null, sessionId: null, source: "none", needsShare: false });
  });

  it("treats a missing start time as last, not first", () => {
    const undated: UpcomingSession = { ...joinedSooner, startAt: null };
    const t = pickReferralTarget({
      hosted,
      joined: undated,
      tokenForUpcoming: () => "tok",
      latestShare: null,
    });
    expect(t.sessionId).toBe("s-hosted");
  });

  it("survives an unparseable start time without crashing", () => {
    const bad: UpcomingSession = { ...joinedSooner, startAt: "tomorrow-ish" };
    const t = pickReferralTarget({
      hosted,
      joined: bad,
      tokenForUpcoming: () => "tok",
      latestShare: null,
    });
    expect(t.sessionId).toBe("s-hosted");
  });

  it("carries the session title so the UI can name what it links to", () => {
    const t = pickReferralTarget({
      hosted,
      joined: null,
      tokenForUpcoming: () => "tok",
      latestShare: null,
    });
    expect(t.title).toBe("Friday Night Futsal 5v5");
    expect(t.slug).toBe("friday-futsal");
  });
});

describe("the server function actually uses the picker", () => {
  it("no longer returns the newest player_shares row outright", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const src = readFileSync(
      path.resolve(__dirname, "..", "lib", "player-share.functions.ts"),
      "utf8",
    );
    const fn = src.slice(
      src.indexOf("export const getLatestReferralLink"),
      src.indexOf("export const recordPlayerCardShare"),
    );
    expect(fn).toContain("pickReferralTarget(");
    expect(fn).toContain('eq("host_id", userId)');
    expect(fn).toContain('from("session_participants")');
  });
});
