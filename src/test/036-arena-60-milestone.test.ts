import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  arenaMilestoneLine,
  crossedArenaMilestone,
  type ArenaMilestone,
} from "@/lib/arena-milestone";

describe("Spec036 A60 — one-minute and 30-second Arena announcer cues", () => {
  it("announces the first crossing of 1:00, then 0:30; never on each 250ms tick", () => {
    const timeline = [420, 419, 61, 60, 60, 59, 31, 30, 30, 29, 10, 9, 0];
    let previous = timeline[0];
    const delivered = new Set<ArenaMilestone>();
    const events: ArenaMilestone[] = [];
    for (const next of timeline.slice(1)) {
      const milestone = crossedArenaMilestone(previous, next, 420);
      if (milestone !== null && !delivered.has(milestone)) {
        events.push(milestone);
        delivered.add(milestone);
      }
      previous = next;
    }
    expect(events).toEqual([60, 30]);
    expect(events.map((mark) => arenaMilestoneLine(mark, 3))).toEqual([
      "One minute left. Workrate until the whistle.",
      "Thirty seconds left.",
    ]);
  });

  it("does not announce 60 seconds at the start of a 1:00 match, nor 30 at a 0:30 match", () => {
    expect(crossedArenaMilestone(60, 59, 60)).toBeNull();
    expect(crossedArenaMilestone(30, 29, 30)).toBeNull();
    expect(crossedArenaMilestone(20, 19, 20)).toBeNull();
    expect(crossedArenaMilestone(10, 9, 420)).toBeNull();
  });

  it("prefers the relevant 30s cue after a delayed tick, not stale 60s commentary", () => {
    expect(crossedArenaMilestone(63, 26, 420)).toBe(30);
    expect(crossedArenaMilestone(75, 8, 420)).toBeNull();
    expect(crossedArenaMilestone(75, 0, 420)).toBeNull();
    expect(crossedArenaMilestone(25, 24, 420)).toBeNull();
  });

  it("gives each of the five ILWIR pillars a short line across games, not a speech barrage", () => {
    const lines = Array.from({ length: 5 }, (_, i) => arenaMilestoneLine(60, i + 1));
    expect(new Set(lines).size).toBe(5);
    expect(lines.every((line) => line.startsWith("One minute left."))).toBe(true);
    expect(lines.map((line) => line.length).every((length) => length <= 70)).toBe(true);
    expect(lines.join(" ").toLowerCase()).toMatch(/iman/);
    expect(lines.join(" ").toLowerCase()).toMatch(/lead/);
    expect(lines.join(" ").toLowerCase()).toMatch(/workrate/);
    expect(lines.join(" ").toLowerCase()).toMatch(/ikhlas/);
    expect(lines.join(" ").toLowerCase()).toMatch(/respect/);
    expect(arenaMilestoneLine(30, 15)).toBe("Thirty seconds left.");
  });

  it("is pure, offline safe, ignores invalid timing and handles pause/resume without duplicate cues", () => {
    expect(crossedArenaMilestone(Number.NaN, 30, 420)).toBeNull();
    expect(crossedArenaMilestone(0, 30, 420)).toBeNull();
    expect(crossedArenaMilestone(60, 60, 420)).toBeNull();
    expect(crossedArenaMilestone(59, 60, 420)).toBeNull();
    const code = readFileSync("src/lib/arena-milestone.ts", "utf8");
    expect(code).not.toMatch(/fetch\(|supabase|localStorage|speechSynthesis|AudioContext/);
  });

  it("wires refs, explicit start/reset, an accessible caption and mute-aware local speech", () => {
    const code = readFileSync("src/components/arena/StandaloneArenaPage.tsx", "utf8");
    expect(code).toContain(
      "crossedArenaMilestone(previousClockSecondRef.current, left, s.duration)",
    );
    expect(code).toContain(
      "previousClockSecondRef.current = remaining <= 0 ? s.duration : remaining;",
    );
    expect(code).toContain("deliveredMilestonesRef.current.add(milestone)");
    expect(code).toContain("deliveredMilestonesRef.current.clear()");
    expect(code).toContain("arenaMilestoneLine(milestone, s.game)");
    expect(code).toContain("dedupeKey: `milestone-${s.game}-${milestone}`");
    expect(code).toContain('aria-live="polite"');
    expect(code).toContain("s.duration >= 180 && left > 60");
    expect(code).toContain('announcer.speak("Halfway. Workrate and respect."');
  });
});
