import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { canCastMvpBallot, eligibleMvpPlayerIds } from "@/lib/sessions/mvp-eligibility";
const source = (p: string) => readFileSync(p, "utf8");
const server = source("src/lib/session-wrapup.functions.ts");
const ui = source("src/components/sessions/SessionWrapupCard.tsx");
const cron = source("src/routes/api/public/hooks/session-mvp-autoclose.ts");
const invite = source("src/routes/_tabs.sessions.tsx");
const legacyAwards = source("src/lib/mvp.functions.ts");
const arena = source("src/lib/session-arena.functions.ts");
const sessionMvpGuardSql = source("supabase/migrations/20261113061000_spec036_mvp_session_fields_system_only.sql");
const atomicSql = source("supabase/migrations/20261113054700_spec036_mvp_system_atomic_settlement.sql");
const ballotAclSql = source("supabase/migrations/20261113055500_spec036_mvp_ballot_server_write_only.sql");

describe("Spec036 A97-A101 — host + joined player MVP and automatic selection", () => {
  const host = "host";
  const nominees = eligibleMvpPlayerIds([
    { user_id: "host", status: "joined" },
    { user_id: "player", status: "joined" },
    { user_id: "other", status: "attended" },
    { user_id: "guest", status: "waitlist" },
  ], host);
  it("accepts host and real joined-player ballot once, excludes host nomination, guests and outsiders", () => {
    expect(nominees).toEqual(["other", "player"]);
    expect(canCastMvpBallot(host, host, nominees)).toBe(true);
    expect(canCastMvpBallot("player", host, nominees)).toBe(true);
    expect(canCastMvpBallot("guest", host, nominees)).toBe(false);
    expect(canCastMvpBallot("visitor", host, nominees)).toBe(false);
    expect(canCastMvpBallot(null, host, nominees)).toBe(false);
    expect(ballotAclSql).toContain("DROP POLICY IF EXISTS mvp_vote_attendee_write");
    expect(ballotAclSql).toContain("REVOKE INSERT, UPDATE, DELETE");
    expect(ballotAclSql).toContain("authenticated");
    expect(server).toContain('error: "no_self_vote"');
    expect(server).toContain('error.code === "23505" ? "already_voted"');
  });
  it("system starts voting at end and closes 48 hours later using an active cron", () => {
    expect(cron).toContain("const recentEndIso");
    expect(cron).toContain("endMs + 48 * 3_600_000");
    expect(cron).toContain('.is("mvp_voting_closes_at", null)');
    expect(cron).toContain("openFailed");
    expect(cron).toContain("_resolveSessionMvpInternal");
    expect(server).toContain('error: "automatic_resolution_only"');
    expect(legacyAwards).toContain('if (data.category === "mvp") throw new Error("session_mvp_system_vote_only")');
    expect(server).toContain('error: "voting_not_closed"');
    expect(server).toContain('rpc("settle_session_mvp_atomic"');
    expect(atomicSql).toContain('FOR UPDATE');
    expect(atomicSql).toContain('ON CONFLICT (session_id,category) DO NOTHING');
    expect(atomicSql).toContain("IF COALESCE(auth.role(), '') <> 'service_role'");
    expect(atomicSql).toContain("IF OLD.category = 'mvp' OR NEW.category = 'mvp'");
    expect(server).toContain('error: "votes_unavailable"');
    expect(server).not.toContain("pick a winner from the tied players");
  });
  it("settles fair nominee-only votes with a stable system tie rule and separate win XP", () => {
    expect(server).toContain("!canCastMvpBallot(v.voter_user_id, s.host_id, nominees)");
    expect(server).toContain("!nominees.includes(v.nominee_user_id)");
    expect(server).toContain("a.localeCompare(b)");
    expect(server).toContain('_ref_type: "mvp_vote"');
    expect(server).toContain('_ref_type: "mvp_win"');
    expect(server).toContain("MVP_WIN_XP");
    expect(server).toContain('event: "session_mvp_awarded"');
    expect(server).toContain("createBellNotification");
  });
  it("uses actual tier rings for every voter card and winner, with memorable accessible top-three ranking", () => {
    expect(ui).toContain("AvatarTier");
    expect(ui).toContain("asDisplayTier(tier)");
    expect(ui).toContain("tier={n.tier}");
    expect(ui).toContain("tier={t.tier}");
    expect(ui).toContain("aria-label={`Vote for ${n.display_name} as session MVP`}");
    expect(ui).toContain("mvp-live-rank-");
    expect(ui).toContain("mvp-final-podium");
    expect(ui).toContain("mvp-voting-deadline");
    expect(ui).toContain("motion-reduce:animate-none");
    expect(ui).not.toContain("Resolve now (use tally)");
  });
  it("preserves host review and attendance facts while using grounded brand pillars and host voting", () => {
    expect(invite).toContain("buildReviewWhatsAppMessage");
    expect(invite).toContain("adds +40 attendance XP");
    expect(invite).toContain("10 review XP");
    expect(invite).toContain("The host and every eligible joined non-host player can each vote once");
    expect(invite).toContain("Iman · Leadership · Workrate · Ikhlas · Respect");
    expect(invite).toContain("No Ego. Just ILWIR.");
  });
  it("blocks authenticated MVP deadline/winner-field tampering and keeps arena deadline anchored to end_at", () => {
    expect(sessionMvpGuardSql).toContain("BEFORE INSERT OR UPDATE ON public.sessions");
    expect(sessionMvpGuardSql).toContain("NEW.mvp_user_id IS DISTINCT FROM OLD.mvp_user_id");
    expect(sessionMvpGuardSql).toContain("NEW.mvp_resolved_at IS DISTINCT FROM OLD.mvp_resolved_at");
    expect(sessionMvpGuardSql).toContain("NEW.mvp_voting_closes_at IS DISTINCT FROM OLD.mvp_voting_closes_at");
    expect(sessionMvpGuardSql).toContain("session_mvp_system_owned");
    expect(arena).toContain('select("end_at,status")');
    expect(arena).toContain("const deadlineMs = endMs + 48 * 3_600_000");
    expect(arena).not.toContain("mvp_voting_closes_at: new Date(Date.now() + 48");
  });
});