import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("src/components/arena/StandaloneArenaPage.tsx", "utf8");

describe("Spec036 A69 Arena SSR/localStorage hydration", () => {
  it("uses identical server and initial-client scoreboard values", () => {
    expect(source).toContain("useState<StaffArenaState>(DEFAULT_STATE)");
    expect(source).toContain("useState<ArenaArchive[]>([])");
    expect(source).not.toContain("useState<StaffArenaState>(() => loadState())");
    expect(source).not.toContain("useState<ArenaArchive[]>(loadArchive)");
  });
  it("restores archived games, goal ledger and timer only after hydration", () => {
    expect(source).toContain("const snapshot = loadState();");
    expect(source).toContain("setS(snapshot);");
    expect(source).toContain("setArchives(loadArchive());");
    expect(source).toContain("setRemaining(snapshot.duration);");
    expect(source).toContain("setRestored(true);");
    expect(source).toContain("leftPlayers: Array.isArray(saved.leftPlayers)");
    expect(source).toContain("goals: Array.isArray(saved.goals)");
  });
  it("does not overwrite localStorage until the restored state is ready", () => {
    expect(source).toContain("if (restored) saveState(s);");
    expect(source).toContain("}, [s, restored]);");
    expect(source).toContain('const LS_KEY = "ilwir.staff-arena.v1"');
  });
  it("retains dedicated anonymous-only offline SW cache", () => {
    const sw = readFileSync("public/arena-sw.js", "utf8");
    expect(sw).toContain('const ARENA_URL = "/arena";');
    expect(sw).toContain('credentials: "omit"');
    expect(sw).not.toContain("session_id");
    expect(sw).toContain("ARENA_WARM_RESULT");
  });
});


describe("Spec036 A69 announcer opt-out is SSR stable", () => {
  it("restores voice-off only after hydration, without auto-speaking", () => {
    expect(source).toContain("useState<boolean>(true)");
    expect(source).toContain("setAnnouncerOn(loadAnnouncerEnabled())");
    expect(source).not.toContain("useState<boolean>(() => loadAnnouncerEnabled())");
    expect(source).toContain('data-arena-hydration="post-mount-v2"');
  });
});
