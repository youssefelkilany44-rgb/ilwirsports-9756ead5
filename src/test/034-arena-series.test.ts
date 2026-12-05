import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  captureArenaGame, upsertArenaGame, restoreArenaGame,
  arenaStandings, isArenaGameRecord,
} from "@/lib/arena-series";

const base = {
  game: 1,
  leftName: "Green Mambas", rightName: "Lemon United",
  leftColor: "#00ff99", rightColor: "#ffc600",
  leftScore: 2, rightScore: 1, leftFouls: 1, rightFouls: 2,
  leftReds: 0, rightReds: 1, history: [], duration: 420,
  gameCompleted: false,
};
describe("034 offline Arena game ledger", () => {
  it("captures an immutable snapshot with foul/card/name and clock data", () => {
    const first = captureArenaGame(base, true, 1000);
    expect(first).toMatchObject({ game: 1, leftName: "Green Mambas", leftScore: 2,
      rightName: "Lemon United", rightScore: 1, leftFouls: 1, rightReds: 1,
      duration: 420, completed: true, savedAt: 1000 });
    expect(isArenaGameRecord(first)).toBe(true);
    expect(restoreArenaGame(first)).toMatchObject({ leftName: "Green Mambas", leftScore: 2, gameCompleted: true });
  });
  it("revisiting Game 1 restores its score without overwriting Game 2", () => {
    const game1 = captureArenaGame(base, true, 1000);
    const game2 = captureArenaGame({ ...base, game: 2, leftScore: 0, rightScore: 3, history: [] }, true, 2000);
    const records = upsertArenaGame(upsertArenaGame([],game1), game2);
    const changed = captureArenaGame({ ...base, leftScore: 4 }, true, 3000);
    const updated = upsertArenaGame(records,changed);
    expect(updated.map(g=>[g.game,g.leftScore,g.rightScore])).toEqual([[1,4,1],[2,0,3]]);
    expect(restoreArenaGame(updated[1]).rightScore).toBe(3);
  });
  it("computes four-team standings with 3 points for a win and 1 for a draw", () => {
    const r1 = captureArenaGame(base,true,1000); // green 2-1 lemon
    const r2 = captureArenaGame({...base,game:2,leftName:"Tigers",rightName:"Blue",leftScore:1,rightScore:1},true,2000);
    const r3 = captureArenaGame({...base,game:3,leftName:"Green Mambas",rightName:"Blue",leftScore:0,rightScore:1},true,3000);
    const standings = arenaStandings([r1,r2,r3]);
    expect(standings).toHaveLength(4);
    expect(standings.find(t=>t.name==="Blue")).toMatchObject({played:2,won:1,drawn:1,points:4,gf:2,ga:1,gd:1});
    expect(standings.find(t=>t.name==="Green Mambas")?.points).toBe(3);
    expect(standings.find(t=>t.name==="Lemon United")?.points).toBe(0);
  });
  it("excludes incomplete games; never invents points before next/finalize", () => {
    expect(arenaStandings([captureArenaGame(base,false,1000)])).toEqual([]);
  });
  it("ignores same-name self fixtures instead of awarding false points", () => {
    const bad=captureArenaGame({...base,leftName:"Home",rightName:" home "},true,1000);
    expect(arenaStandings([bad])).toEqual([]);
  });
  it("recognizes invalid cached records and never trusts them", () => {
    expect(isArenaGameRecord({game:1,leftName:"A"})).toBe(false);
    expect(isArenaGameRecord({ ...captureArenaGame(base,true,1), leftScore: "broken"})).toBe(false);
  });
  it("stores only local records and leaves the official session Arena unchanged", () => {
    const src=readFileSync("src/lib/arena-series.ts","utf8");
    expect(src).not.toMatch(/supabase|createServerFn|session_id|fetch\(/);
    const arena=readFileSync("src/components/arena/StandaloneArenaPage.tsx","utf8");
    expect(arena).toContain('const LS_ARCHIVE_KEY = "ilwir.arena.finished-series.v1";');
    expect(arena).toContain('aria-label={t("asa.games.aria")}');
    expect(arena).toContain('aria-label={t("asa.standings.aria")}');
    expect(arena).toContain('const nextGame = () => {');
    expect(arena).toContain('goToGame(s.game + 1, true)');
    expect(arena).toContain('const startNewSeries = () => {');
    expect(arena).toContain('ARENA_PLAY_URL = "https://ilwirsports.app/play"');
    expect(arena).not.toContain('<option value="siren">');
    expect(arena).toContain('aria-label={t("asa.buzzer.groupAria")}');
    expect(arena).toContain('aria-label={t("asa.share.aria")}');
  });
});
