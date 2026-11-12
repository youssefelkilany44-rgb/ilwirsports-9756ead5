import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { arenaSoundOutput } from "@/lib/arena-engine";
import { pickLocalArenaVoice } from "@/hooks/use-arena-announcer";

const read = (path: string) => readFileSync(path, "utf8");
const review = read("src/routes/sessions_.$sessionId.review.tsx");
const section = read("src/components/reviews/SessionReviewSection.tsx");
const form = read("src/components/reviews/SessionReviewForm.tsx");
const copy = read("src/lib/review-i18n.ts");
const backend = read("src/lib/session-wrapup.functions.ts");
const wrap = read("src/components/sessions/SessionWrapupCard.tsx");

describe("Spec036 A83 — existing MVP + review UX", () => {
  it("reuses the original MVP leaderboard while allowing non-scanned account voters", () => {
    expect(review).toContain('data-testid="review-mvp-spotlight"');
    expect(review).toContain("SessionWrapupCard");
    expect(review).toContain('windowState.state === "open"');
    expect(review).toContain('signedIn ? (');
    expect(review).toContain('<SessionWrapupCard sessionId={sessionId} status="completed" />');
    expect(wrap).toContain("getMvpVoteState");
    expect(wrap).toContain("castMvpVote");
    // The winner award is now written transactionally by the private SQL RPC.
    expect(backend).toContain('rpc("settle_session_mvp_atomic"');
    expect(backend).toContain('rpc("refresh_leaderboards")');
    expect(backend).toContain("VOTE_WINDOW_HOURS = 48");
    expect(backend).toContain("MVP_WIN_XP = 25");
  });

  it("keeps private profiles hidden even when the public ballot is visible to account holders", () => {
    expect(review).toContain("To vote next time, join an ILWIR SPORTS session as a player.");
    expect(backend).toContain('const mayShowBallot = s.visibility === "public" || mayReadRoster');
    expect(backend).toContain("profile?.is_public === true");
    expect(backend).toContain("eligible_nominees: eligibleNominees");
    expect(backend).toContain("tally: mayShowBallot ? tallyArr : []");
    expect(backend).toContain("mvp_profile: mayShowBallot && s.mvp_user_id");
  });

  it("rejects early, duplicate, private-session outsider and invalid-nominee votes", () => {
    expect(backend).toContain('error: "voting_not_open"');
    expect(backend).toContain('error: "session_access_required"');
    expect(backend).toContain('error.code === "23505" ? "already_voted"');
    expect(backend).toContain("!nominees.includes(data.nominee_user_id)");
    expect(backend).toContain('error: "automatic_resolution_only"');
    expect(backend).not.toContain("auto_close: false");
    expect(backend).not.toContain("auto_close: !!data.auto_close");
    expect(backend).toContain('error: "voter_not_eligible"');
  });

  it("lets signed-in public viewers open a timely ballot and removes the scan requirement", () => {
    expect(wrap).toContain("{data.can_open_voting ? <button");
    expect(wrap).toContain("const eligible = data.can_vote && !hasVoted");
    expect(wrap).not.toContain("Get scanned in next time to vote");
  });

  it("uses one review heading and explains review XP versus confirmed attendance", () => {
    expect(review).toContain("hidePrompt={embedded}");
    expect(section).toContain("!hidePrompt && <SessionReviewPrompt");
    expect(copy).toContain("40 review-confirmed attendance XP");
    expect(copy).toContain("Hosts, guests and waitlisted users do not earn attendance XP");
    expect(form).toContain("Your review confirms attendance.");
    expect(form).toContain("QR check-in is optional.");
  });
});

describe("Spec036 A82 — offline clarity sound output", () => {
  it("builds and reuses a bounded presence EQ + dynamics compressor", () => {
    const destination = {} as AudioDestinationNode;
    const compressor = {
      threshold: { value: 0 }, knee: { value: 0 }, ratio: { value: 0 },
      attack: { value: 0 }, release: { value: 0 },
      connect: vi.fn(() => destination),
    };
    const presence = {
      type: "",
      frequency: { value: 0 },
      Q: { value: 0 },
      gain: { value: 0 },
      connect: vi.fn(() => compressor),
    };
    const ac = {
      destination,
      createBiquadFilter: vi.fn(() => presence),
      createDynamicsCompressor: vi.fn(() => compressor),
    } as unknown as AudioContext;
    expect(arenaSoundOutput(ac)).toBe(presence);
    expect(arenaSoundOutput(ac)).toBe(presence);
    expect(ac.createBiquadFilter).toHaveBeenCalledTimes(1);
    expect(ac.createDynamicsCompressor).toHaveBeenCalledTimes(1);
    expect(presence.frequency.value).toBeGreaterThanOrEqual(1000);
    expect(presence.frequency.value).toBeLessThanOrEqual(4000);
    expect(presence.gain.value).toBeLessThanOrEqual(3);
    expect(compressor.ratio.value).toBeLessThanOrEqual(6);
    expect(presence.connect).toHaveBeenCalledWith(compressor);
    expect(compressor.connect).toHaveBeenCalledWith(destination);
  });

  it("prefers a recognizable installed male voice and never chooses a remote one", () => {
    const voice = (name: string, lang: string, localService: boolean) =>
      ({ name, lang, localService } as SpeechSynthesisVoice);
    const voices = [
      voice("Microsoft Zira", "en-US", true),
      voice("Microsoft David", "en-US", true),
      voice("Remote Daniel", "en-GB", false),
    ];
    expect(pickLocalArenaVoice(voices)?.name).toBe("Microsoft David");
    expect(pickLocalArenaVoice([voices[2]])).toBeNull();
  });

  it("routes alarm and final-ten-second bleeps through the shared offline pipeline", () => {
    const engine = read("src/lib/arena-engine.tsx");
    const announcer = read("src/hooks/use-arena-announcer.ts");
    expect(engine).toContain("master.connect(arenaSoundOutput(ac))");
    expect(engine).toContain("o.connect(g).connect(arenaSoundOutput(ac))");
    expect(engine).not.toContain("fetch(");
    expect(announcer).toContain("locals.filter");
    expect(announcer).toContain("u.volume = 1");
    expect(announcer).toContain("if (!supported || !enabled || muted || !voice) return");
  });
});
