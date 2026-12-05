import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { boundedArenaDuration } from "@/lib/arena-local-events";
import {
  captureArenaGame,
  removeArenaGame,
  visibleArenaGames,
  arenaStandings,
  upsertArenaGame,
} from "@/lib/arena-series";
import { pickLocalArenaVoice } from "@/hooks/use-arena-announcer";

const scoreboard = {
  game: 1,
  leftName: "Green Mambas",
  rightName: "Yellow Canaries",
  leftColor: "#0f0",
  rightColor: "#ff0",
  leftScore: 2,
  rightScore: 1,
  leftFouls: 1,
  rightFouls: 0,
  leftReds: 0,
  rightReds: 0,
  history: [],
  duration: 30,
  gameCompleted: true,
};
const source = () => readFileSync("src/components/arena/StandaloneArenaPage.tsx", "utf8");

describe("Spec036 A53 — honest 10-second duration bounds", () => {
  it("moves 30 → 20 → 10 and never allows a zero or negative-length game", () => {
    expect(boundedArenaDuration(30 - 10)).toBe(20);
    expect(boundedArenaDuration(20 - 10)).toBe(10);
    expect(boundedArenaDuration(10 - 10)).toBe(10);
    expect(boundedArenaDuration(-100)).toBe(10);
    expect(boundedArenaDuration(Number.NaN)).toBe(30);
    expect(boundedArenaDuration(3601)).toBe(3600);
  });
  it("keeps the minute step honest and disables decrement at minimum and while running", () => {
    const code = source();
    expect(code).toContain("disabled={running || s.duration < 70}");
    expect(code).toContain("disabled={running || s.duration <= 10}");
    expect(code).toContain("boundedArenaDuration(sec)");
    expect(code).toContain('aria-label={t("asa.length.dec10")}');
  });
});

describe("Spec036 A54–A57 — local audio, optional announcer and explicit preview", () => {
  it("uses only localService voices, never a remote voice when offline", () => {
    const remote = { localService: false, lang: "en-GB", name: "Cloud" } as SpeechSynthesisVoice;
    const local = { localService: true, lang: "ms-MY", name: "Device" } as SpeechSynthesisVoice;
    expect(pickLocalArenaVoice([remote])).toBeNull();
    expect(pickLocalArenaVoice([remote, local])).toBe(local);
    expect(pickLocalArenaVoice([])).toBeNull();
  });
  it("announces at start/midpoint and counts 10→1 before sound at zero", () => {
    const code = source();
    expect(code).toContain("if (!hasStarted) {");
    expect(code).toContain('t("asa.speak.start")');
    expect(code).toContain("midpointGameRef.current !== s.game");
    expect(code).toContain('announcer.speak(t("asa.speak.halfway")');
    expect(code).toContain("left > 0 && left <= 10");
    expect(code).toContain("lastCountdownRef.current.second !== left");
    expect(code).toContain("fireCountdownBeep(left, s.soundOn");
    // The end-of-game sound moved to a dedicated full-time whistle; the mute
    // gating it pins (soundOn ? volume : 0) is unchanged.
    expect(code).toContain("fireFullTimeBuzzer(s.buzzer, s.soundOn ? s.volume : 0)");
    expect(code).toContain('t("asa.result.fulltimeDraw",');
  });
  it("offers an audible user-initiated local test for the selected buzzer and volume", () => {
    const code = source();
    expect(code).toContain("const previewSelectedBuzzer = () => {");
    expect(code).toContain("audio.resume().then(() => fireBuzzer(s.buzzer, s.volume))");
    expect(code).toContain('t("asa.buzzer.testSound")');
    expect(code).toContain("disabled={!s.soundOn || s.volume <= 0}");
    expect(code).toContain('"stadium"');
    expect(code).toContain('id="arena-buzzer-volume"');
  });
});

describe("Spec036 A58–A59 — reversible local UI and explicit game deletion", () => {
  it("removes only the chosen completed game, leaving the other match and corrected standings", () => {
    const g1 = captureArenaGame(scoreboard, true, 100);
    const g2 = captureArenaGame({ ...scoreboard, game: 2, leftScore: 0, rightScore: 3 }, true, 200);
    const saved = upsertArenaGame([g1], g2);
    const remaining = removeArenaGame(saved, 1);
    expect(saved).toHaveLength(2);
    expect(remaining.map((g) => g.game)).toEqual([2]);
    expect(arenaStandings(saved).find((g) => g.name === "Green Mambas")?.played).toBe(2);
    expect(arenaStandings(remaining).find((g) => g.name === "Green Mambas")).toMatchObject({
      played: 1,
      lost: 1,
      gf: 0,
      ga: 3,
      points: 0,
    });
    expect(removeArenaGame(remaining, 999)).toEqual(remaining);
  });
  it("does not resurrect a deleted active game as an empty record, even across a new game", () => {
    const first = captureArenaGame(scoreboard, true, 100);
    const second = captureArenaGame(
      { ...scoreboard, game: 2, leftScore: 0, rightScore: 4 },
      true,
      200,
    );
    expect(visibleArenaGames([], scoreboard, true)).toEqual([]);
    const kept = removeArenaGame([first, second], 1);
    expect(visibleArenaGames(kept, scoreboard, true).map((g) => g.game)).toEqual([2]);
    expect(visibleArenaGames([], scoreboard, false)).toHaveLength(1);
    const code = source();
    expect(code).toContain("hideEmptyCurrentRecord: true");
    expect(code).toContain("cur.hideEmptyCurrentRecord");
    expect(code).toContain("visibleArenaGames(s.gameRecords, s, s.hideEmptyCurrentRecord)");
  });
  it("requires confirmation and excludes finalized/live-clock game deletion", () => {
    const code = source();
    expect(code).toContain("if (running || s.seriesFinalized) return;");
    expect(code).toContain('window.confirm(t("asa.confirm.deleteGame"');
    expect(code).toContain("removeArenaGame(s.gameRecords, gameNumber)");
    expect(code).toContain("disabled={running || s.seriesFinalized}");
    expect(code).toContain('t("asa.notice.gameRemoved",');
    expect(code).toContain("setHistoryOpen(true)");
    expect(code).toContain('t("asa.history.expand")');
    expect(code).toContain('t("asa.history.collapse")');
  });
  it("writes only local state and never touches official session or payment records", () => {
    const code = source();
    expect(code).not.toMatch(/supabase\.from\(|\.rpc\("join_session"|fetch\(/);
    expect(code).toContain('const LS_KEY = "ilwir.staff-arena.v1"');
    expect(code).toContain("saveState(s);");
  });
});
