import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  arenaDeadline, arenaSecondsRemaining,
  adjustLocalPenalty, undoLastArenaEvent, type ArenaLocalEvent,
} from "@/lib/arena-local-events";
import { MAIN_NAV_ITEMS, MAIN_NAV_TAB_COUNT, PRIMARY_NAV_ITEMS } from "@/lib/main-nav";

const initial = {
  leftScore: 0, rightScore: 0, leftFouls: 0, rightFouls: 0,
  leftReds: 0, rightReds: 0, game: 1, history: [] as ArenaLocalEvent[],
};
const source = () => readFileSync("src/components/arena/StandaloneArenaPage.tsx", "utf8");

describe("034 Arena timer — pause/resume is not reset", () => {
  it("uses absolute wall-clock to calculate remaining seconds", () => {
    const startedAt = 1_000_000;
    const due = arenaDeadline(startedAt, 7 * 60, 7 * 60);
    expect(arenaSecondsRemaining(due, startedAt + 74_000)).toBe(346);
    const paused = arenaSecondsRemaining(due, startedAt + 74_000);
    const resumedDue = arenaDeadline(startedAt + 200_000, paused, 7 * 60);
    expect(arenaSecondsRemaining(resumedDue, startedAt + 215_000)).toBe(331);
    expect(arenaSecondsRemaining(resumedDue, startedAt + 600_000)).toBe(0);
  });
  it("resets only via explicit duration selection/reset, not running=false effect", () => {
    const code = source();
    expect(code).toContain("setRemaining(arenaSecondsRemaining(endAtRef.current, Date.now()))");
    expect(code).toContain("setHasStarted(true)");
    expect(code).toContain('{hasStarted ? t("asa.resume") : t("asa.start")}');
    expect(code).not.toContain('if (!running) setRemaining(s.duration);');
    expect(code).toContain('if (running) return; // The live countdown is authoritative until paused.');
  });
});
describe("034 Arena local-only fouls/red corrections", () => {
  it("records +1 and -1, and Undo Last restores exactly one prior change", () => {
    const a = adjustLocalPenalty(initial, "left", "foul", +1, 1);
    const b = adjustLocalPenalty(a, "left", "foul", +1, 2);
    const c = adjustLocalPenalty(b, "left", "foul", -1, 3);
    expect(c.leftFouls).toBe(1);
    expect(c.history.map(h => [h.kind, h.before, h.after])).toEqual([
      ["foul", 0, 1], ["foul", 1, 2], ["foul", 2, 1],
    ]);
    const undo = undoLastArenaEvent(c);
    expect(undo.leftFouls).toBe(2);
    expect(undo.history).toHaveLength(2);
    expect(undoLastArenaEvent(undo).leftFouls).toBe(1);
  });
  it("never takes a penalty below zero or records a fake decrement", () => {
    const a = adjustLocalPenalty(initial, "left", "red card", -1, 1);
    expect(a).toBe(initial);
    expect(a.history).toHaveLength(0);
    const b = adjustLocalPenalty(initial, "right", "red card", +1, 2);
    expect(b.rightReds).toBe(1);
    expect(b.leftReds).toBe(0);
    const c = adjustLocalPenalty(b, "right", "red card", -1, 3);
    expect(c.rightReds).toBe(0);
    expect(undoLastArenaEvent(c).rightReds).toBe(1);
  });
  it("does not undo a previous game's event", () => {
    const a = adjustLocalPenalty(initial, "left", "foul", +1, 3);
    const b = { ...a, game: 2 };
    expect(undoLastArenaEvent(b)).toBe(b);
  });
  it("does not make official session API calls", () => {
    const file = readFileSync("src/lib/arena-local-events.ts", "utf8");
    expect(file).not.toMatch(/supabase|createServerFn|\/sessions\//);
  });
});
describe("034 owner overrides and responsive hierarchy", () => {
  it("keeps original seven primary destinations, while Home still links to Arena", () => {
    expect(MAIN_NAV_TAB_COUNT).toBe(7);
    expect(PRIMARY_NAV_ITEMS).toHaveLength(7);
    expect(MAIN_NAV_ITEMS.some(x => x.to === "/arena")).toBe(false);
    expect(readFileSync("src/routes/_tabs.index.tsx", "utf8")).toContain('to="/arena"');
  });
  it("foreground layers and 44px controls are above ambient scoreboard backdrop", () => {
    const code = source();
    expect(code).toContain('className="relative z-10 grid flex-none');
    expect(code).toContain('aria-expanded={settingsOpen}');
    expect(code).toContain('aria-controls="arena-game-settings"');
    expect(code).toContain('<footer className="relative z-10');
    expect(code).toContain('<header className="sticky top-0 z-30');
    expect(code).toContain("disabled={running}");
    expect(code).toContain('aria-label={t("asa.pause.aria")}');
    expect(code).toContain('aria-label={hasStarted ? t("asa.resume.aria") : t("asa.start.aria")}');
  });
  it("chat bubble uses the same noncropping profile avatar at a recognizable size", () => {
    const chat = readFileSync("src/components/chat/ChatBubble.tsx", "utf8");
    expect(chat).toContain("size={40}");
    expect(chat).toContain("<AvatarTier");
    expect(readFileSync("src/components/identity/PlayerAvatar.tsx", "utf8")).toContain('resizeMode="contain"');
  });
  it("restores revision-gated preview auth reads after Lovable bot sync", () => {
    const auth = readFileSync("src/integrations/supabase/previewAuthStorage.ts", "utf8");
    expect(auth).toContain("const revisions = new Map<string, number>();");
    expect(auth).toContain("if (revision(key) !== startedAt || readLocal(key) !== local)");
    expect(auth).toContain("changed(key);");
  });
});
