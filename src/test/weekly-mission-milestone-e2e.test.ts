/**
 * End-to-end-ish guard for the Weekly Mission completion flow.
 *
 * Asserts the source-level invariants the UI relies on after a "6th mission"
 * completion:
 *   - completeMission's milestone branch lives within the first 6000 chars of
 *     the function body (the "corrected slice size" used by static tests).
 *   - The gated milestone block (`if (mile && !mileErr)`) is what flips
 *     `milestoneUnlocked = true`.
 *   - The profile route renders <MilestoneCard /> gated by
 *     `milestoneJustUnlocked && !milestoneSeen` so it only animates on the
 *     real unlock and never on refresh / back nav.
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";

const SLICE = 6000;

let serverSrc = "";
let routeSrc = "";

beforeAll(() => {
  serverSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/profile.functions.ts"), "utf8");
  routeSrc = fs.readFileSync(path.join(process.cwd(), "src/routes/_tabs.profile.tsx"), "utf8");
});

describe("weekly mission completion → milestone unlock (e2e source guard)", () => {
  it("completeMission body within SLICE chars contains the gated milestone unlock", () => {
    const fnIdx = serverSrc.indexOf("export const completeMission");
    expect(fnIdx).toBeGreaterThan(-1);
    const fnBlock = serverSrc.slice(fnIdx, fnIdx + SLICE);
    // The milestone unlock is gated by (mile && !mileErr).
    const guardIdx = fnBlock.indexOf("if (mile && !mileErr)");
    expect(guardIdx).toBeGreaterThan(0);
    // milestoneUnlocked = true ONLY appears inside the gated block.
    const afterGuard = fnBlock.slice(guardIdx);
    expect(afterGuard).toMatch(/milestoneUnlocked\s*=\s*true/);
    expect(fnBlock.slice(0, guardIdx)).not.toMatch(/milestoneUnlocked\s*=\s*true/);
  });

  it("xpAwarded counter is declared and assigned within the same SLICE window", () => {
    const fnIdx = serverSrc.indexOf("export const completeMission");
    const fnBlock = serverSrc.slice(fnIdx, fnIdx + SLICE);
    expect(fnBlock).toMatch(/let\s+xpAwarded\s*=\s*0/);
    // Server-authoritative amount (stored plan), never client data.xp.
    expect(fnBlock).toMatch(/_amount:\s*missionXp/);
    expect(fnBlock).not.toMatch(/_amount:\s*data\.xp/);
  });

  it("profile route renders the gated MilestoneCard block (no replay on refresh)", () => {
    expect(routeSrc).toMatch(
      /<MilestoneCard\s+reduced=\{!!reduced\}\s+animateEntry=\{milestoneJustUnlocked\s*&&\s*!milestoneSeen\}/,
    );
    // The "seen" key is persisted per-week so back-nav doesn't replay.
    expect(routeSrc).toMatch(/milestoneStorageKey\s*=\s*\(ws:\s*string\)/);
    expect(routeSrc).toMatch(/localStorage\.setItem\(milestoneStorageKey\(ws\),\s*["']1["']\)/);
  });

  it("milestone success toast fires only when server confirms milestoneUnlocked", () => {
    // Anchor on the guard itself so this doesn't drift as the mutation grows.
    const guardIdx = routeSrc.indexOf("if (res?.milestoneUnlocked)");
    expect(guardIdx).toBeGreaterThan(-1);
    expect(routeSrc.slice(guardIdx, guardIdx + 800)).toMatch(
      /toast\.success\(\s*["']Weekly Milestone unlocked["']/,
    );
  });
});
