import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  addArenaPlayer, assignArenaGoal, arenaTopScorers, correctArenaScore,
  recordArenaGoal, removeArenaGoal, removeArenaPlayer, renameArenaPlayer,
  isArenaGoal, isArenaPlayer,
} from "@/lib/arena-player-goals";
import { undoLastArenaEvent, type ArenaLocalEvent } from "@/lib/arena-local-events";
import type { ArenaGoal, ArenaPlayer } from "@/lib/arena-player-goals";
import {
  captureArenaGame, removeArenaGame, restoreArenaGame, upsertArenaGame, arenaStandings,
} from "@/lib/arena-series";

const base = () => ({
  game: 1,
  leftName: "Green", rightName: "Gold",
  leftColor: "#00ff99", rightColor: "#ffc600",
  leftScore: 0, rightScore: 0,
  leftFouls: 0, rightFouls: 0,
  leftReds: 0, rightReds: 0,
  history: [] as ArenaLocalEvent[], leftPlayers: [] as ArenaPlayer[],
  rightPlayers: [] as ArenaPlayer[], goals: [] as ArenaGoal[],
  duration: 420, gameCompleted: false,
});

describe("Spec036 A69 — standalone Arena optional player names", () => {
  it("adds, rejects duplicates and unsafe blank names; supports rename without affecting score", () => {
    const s0 = base();
    const a = addArenaPlayer(s0, "left", "  Hassan   Saeed ", "p1");
    expect(a.leftPlayers).toEqual([{ id: "p1", name: "Hassan Saeed" }]);
    expect(addArenaPlayer(a, "left", "hassan saeed", "p2")).toBe(a);
    expect(addArenaPlayer(a, "right", " ", "p3")).toBe(a);
    const b = renameArenaPlayer(a, "left", "p1", "Hassan GK");
    expect(b.leftPlayers[0].name).toBe("Hassan GK");
    expect(b.leftScore).toBe(0);
    expect(a.leftPlayers[0].name).toBe("Hassan Saeed");
    expect(isArenaPlayer(b.leftPlayers[0])).toBe(true);
    expect(isArenaPlayer({ id: "x", name: "" })).toBe(false);
  });

  it("scores one named goal and Undo removes its score and attribution together", () => {
    const a = addArenaPlayer(base(), "left", "Yusuf", "p1");
    const b = recordArenaGoal(a, "left", "goal1", "p1", 123);
    expect(b.leftScore).toBe(1);
    expect(b.goals).toEqual([{ id: "goal1", side: "left", playerId: "p1", playerName: "Yusuf", at: 123 }]);
    expect(isArenaGoal(b.goals[0])).toBe(true);
    const undo = undoLastArenaEvent(b);
    expect(undo.leftScore).toBe(0);
    expect(undo.goals).toEqual([]);
  });

  it("keeps large original team score + button optional; retroactively credits unassigned goal", () => {
    const a = addArenaPlayer(base(), "right", "Ali", "p2");
    const b = correctArenaScore(a, "right", +1, "goal2", 124);
    expect(b.rightScore).toBe(1);
    expect(b.goals[0].playerId).toBeNull();
    const attributed = assignArenaGoal(b, "goal2", "p2");
    expect(attributed.rightScore).toBe(1);
    expect(attributed.goals[0].playerName).toBe("Ali");
    const undo = undoLastArenaEvent(attributed);
    expect(undo.rightScore).toBe(0);
    expect(undo.goals).toEqual([]);
  });

  it("subtracts or deletes a goal without leaving phantom scorer totals and supports Undo", () => {
    const a = addArenaPlayer(base(), "left", "Yusuf", "p1");
    const b = recordArenaGoal(recordArenaGoal(a, "left", "goal1", "p1"), "left", "goal2", "p1");
    const afterDelete = removeArenaGoal(b, "goal1", 400);
    expect(afterDelete.leftScore).toBe(1);
    expect(afterDelete.goals.map(g => g.id)).toEqual(["goal2"]);
    const undoDelete = undoLastArenaEvent(afterDelete);
    expect(undoDelete.leftScore).toBe(2);
    expect(undoDelete.goals.map(g => g.id)).toEqual(["goal2", "goal1"]);
    const afterMinus = correctArenaScore(b, "left", -1, "unused");
    expect(afterMinus.leftScore).toBe(1);
    expect(afterMinus.goals.map(g => g.id)).toEqual(["goal1"]);
    expect(undoLastArenaEvent(afterMinus).leftScore).toBe(2);
  });

  it("deleting a player leaves match score intact and makes their goal unassigned", () => {
    const a = recordArenaGoal(addArenaPlayer(base(), "left", "A", "p1"), "left", "g1", "p1");
    const b = removeArenaPlayer(a, "left", "p1");
    expect(b.leftPlayers).toEqual([]);
    expect(b.leftScore).toBe(1);
    expect(b.goals[0]).toMatchObject({ playerId: null, playerName: null });
    expect(arenaTopScorers([captureArenaGame(b, true)])).toEqual([]);
  });

  it("score aggregates across locally saved games, and deleting one game recalculates top scorers", () => {
    const a = recordArenaGoal(addArenaPlayer(base(), "left", "Yusuf", "p1"), "left", "g1", "p1");
    const g1 = captureArenaGame(a, true);
    const b = recordArenaGoal({ ...a, game: 2, goals: [], history: [], leftScore: 0 }, "left", "g2", "p1");
    const g2 = captureArenaGame(b, true);
    const saved = upsertArenaGame([g1], g2);
    expect(arenaTopScorers(saved)).toMatchObject([{ name: "Yusuf", team: "Green", goals: 2 }]);
    expect(arenaTopScorers(removeArenaGame(saved, 1))).toMatchObject([{ goals: 1 }]);
    expect(restoreArenaGame(g1).goals).toHaveLength(1);
    expect(arenaStandings(saved).find(t => t.name === "Green")?.gf).toBe(2);
  });

  it("restores legacy saved games with no player/goal arrays", () => {
    const old = captureArenaGame(base(), true);
    delete old.goals;
    delete old.leftPlayers;
    delete old.rightPlayers;
    expect(restoreArenaGame(old)).toMatchObject({ goals: [], leftPlayers: [], rightPlayers: [] });
  });

  it("keeps the new player/goal interaction offline and separated from official session Arena", () => {
    const file = readFileSync("src/components/arena/ArenaPlayerGoalsPanel.tsx", "utf8");
    const model = readFileSync("src/lib/arena-player-goals.ts", "utf8");
    const page = readFileSync("src/components/arena/StandaloneArenaPage.tsx", "utf8");
    expect(file).toContain('t("asa.players.title")');
    expect(file).toContain('t("asa.players.goalLog")');
    expect(file).toContain('t("asa.players.cancelRenameAria")');
    expect(file).toContain('t("asa.players.removeGoalAria"');
    expect(page).toContain("ArenaPlayerGoalsPanel");
    expect(page).toContain('t("asa.scorers.title")');
    expect(page).toContain('const LS_KEY = "ilwir.staff-arena.v1"');
    expect(model+file).not.toMatch(/supabase|createServerFn|\.rpc\(|fetch\(/);
  });
});
