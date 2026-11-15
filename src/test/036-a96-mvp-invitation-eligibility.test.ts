import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { canCastMvpBallot, eligibleMvpPlayerIds } from "@/lib/sessions/mvp-eligibility";

const server = readFileSync("src/lib/session-wrapup.functions.ts", "utf8");
const history = readFileSync("src/routes/_tabs.sessions.tsx", "utf8");
const wrapup = readFileSync("src/components/sessions/SessionWrapupCard.tsx", "utf8");

describe("Spec036 A96 — joined-player MVP invitation and vote protection", () => {
  const host = "host";
  const roster = eligibleMvpPlayerIds([
    { user_id: host, status: "joined" },
    { user_id: "alice", status: "joined" },
    { user_id: "bob", status: "attended" },
    { user_id: "alice", status: "joined" },
    { user_id: "guest", status: "waitlist" },
    { user_id: "left", status: "left" },
    { user_id: null, status: "joined" },
  ], host);

  it("includes the joined host alongside real joined/attended players, without requiring QR", () => {
    expect(roster).toEqual(["alice", "bob", "host"]);
    expect(canCastMvpBallot("alice", host, roster)).toBe(true);
    expect(canCastMvpBallot("bob", host, roster)).toBe(true);
    expect(canCastMvpBallot(host, host, roster)).toBe(true);
    expect(canCastMvpBallot("guest", host, roster)).toBe(false);
    expect(canCastMvpBallot("left", host, roster)).toBe(false);
    expect(canCastMvpBallot(null, host, roster)).toBe(false);
    expect(eligibleMvpPlayerIds([{ user_id: host, status: "waitlist" }], host)).toEqual([]);
    expect(eligibleMvpPlayerIds([{ user_id: "alice", status: "joined" }], host)).toEqual(["alice"]);
    expect(server).toContain('if (data.nominee_user_id === userId)'); // One vote, never for yourself.
  });

  it("enforces voter eligibility on the server, not merely in button visibility", () => {
    expect(server).toContain('error: "voter_not_eligible"');
    expect(server).toContain("canCastMvpBallot(userId, s.host_id, nominees)");
    expect(server).toContain("can_vote: isOpen && canCastMvpBallot(userId, s.host_id, nominees)");
    expect(server).toContain('error.code === "23505" ? "already_voted"');
    expect(server).toContain('error: "no_self_vote"');
    expect(server).toContain("eligibleMvpPlayerIds(");
  });

  it("adds only MVP instructions to the existing host review/XP invitation", () => {
    expect(history).toContain("Copy player review invitation");
    expect(history).toContain("Signed-in members can earn 10 review XP where eligible.");
    expect(history).toContain("adds +40 attendance XP and counts toward the attendance leaderboard. No QR scan required.");
    expect(history).toContain("🏆 *Help crown our MVP:*");
    expect(history).toContain("Guests and people who did not join cannot cast MVP votes.");
    expect(history).toContain("Join an ILWIR SPORTS session next time");
    expect(wrapup).toContain("Hosts and joined non-host players can vote once");
  });
});
