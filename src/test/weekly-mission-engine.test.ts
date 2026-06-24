/**
 * Weekly Mission Engine guarantees (Phase 1 + Phase 2).
 *
 * These tests are intentionally source-level / SQL-level — they protect the
 * invariants of the engine without needing a live database:
 *
 *  1. Monthly plan cap (max 4 plans / calendar month) is enforced server-side.
 *  2. Mission XP is clamped to 15..25 server-side (anti-AI-inflation).
 *  3. Milestone XP (+150) is gated on a 6/6 completion count.
 *  4. Locked completions cannot be deleted — no DELETE RLS policy is granted,
 *     so `togglePlanItem({ done: false })` is a no-op and the alreadyDone
 *     branch in `completeMission` does NOT call award_xp.
 *  5. `completeMission` is auth-protected, while read-only plan functions use
 *     soft inline auth so an auth-lapsed client gets a safe empty/fallback
 *     payload instead of a blank-screen 401.
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";

let serverSrc = "";
let migrationsSql = "";

beforeAll(() => {
  serverSrc = fs.readFileSync(
    path.join(process.cwd(), "src/lib/profile.functions.ts"),
    "utf8",
  );
  const dir = path.join(process.cwd(), "supabase", "migrations");
  migrationsSql = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => fs.readFileSync(path.join(dir, f), "utf8"))
    .join("\n\n");
});

describe("Weekly Mission Engine — monthly cap", () => {
  it("declares MAX_PLANS_PER_MONTH = 4", () => {
    expect(serverSrc).toMatch(/MAX_PLANS_PER_MONTH\s*=\s*4\b/);
  });

  it("returns source 'capped' when the cap is reached", () => {
    // The handler must early-return before generating + persisting a new plan.
    expect(serverSrc).toMatch(/source:\s*["']capped["']/);
    expect(serverSrc).toMatch(/monthCount[\s\S]{0,80}MAX_PLANS_PER_MONTH/);
  });

  it("counts plans against the current calendar month only", () => {
    expect(serverSrc).toMatch(/monthStartIso\s*\(/);
    expect(serverSrc).toMatch(/\.gte\(\s*["']created_at["']\s*,\s*monthStart\s*\)/);
  });
});

describe("Weekly Mission Engine — XP clamping", () => {
  it("clamps mission XP to 15..25 on the server", () => {
    expect(serverSrc).toMatch(/MISSION_XP_MIN\s*=\s*15\b/);
    expect(serverSrc).toMatch(/MISSION_XP_MAX\s*=\s*25\b/);
    expect(serverSrc).toMatch(/z\.number\(\)\.int\(\)\.min\(MISSION_XP_MIN\)\.max\(MISSION_XP_MAX\)/);
  });

  it("clampXp() rejects out-of-range AI output", () => {
    // Source-level: ensure normalizePlan routes xp through clampXp.
    expect(serverSrc).toMatch(/clampXp\s*\(/);
    expect(serverSrc).toMatch(/Math\.max\(MISSION_XP_MIN,\s*Math\.min\(MISSION_XP_MAX/);
  });
});

describe("Weekly Mission Engine — milestone XP", () => {
  it("awards +150 milestone XP exactly once per week", () => {
    expect(serverSrc).toMatch(/MILESTONE_XP\s*=\s*150\b/);
    // The milestone insert must come from weekly_milestone_unlocks so the
    // UNIQUE(user_id, week_start) constraint enforces single-award per week.
    expect(serverSrc).toMatch(/weekly_milestone_unlocks/);
    expect(migrationsSql).toMatch(
      /weekly_milestone_unlocks[\s\S]+UNIQUE\s*\(\s*user_id\s*,\s*week_start\s*\)/i,
    );
  });

  it("only fires when count of distinct completions reaches 6", () => {
    expect(serverSrc).toMatch(/count\s*\?\?\s*0\)\s*>=\s*6/);
  });
});

describe("Weekly Mission Engine — locked completions (anti-exploit)", () => {
  it("phase-1 migration drops the DELETE policy on plan_item_completions", () => {
    expect(migrationsSql).toMatch(
      /DROP\s+POLICY\s+IF\s+EXISTS\s+"plan_completions delete own"\s+ON\s+public\.plan_item_completions/i,
    );
  });

  it("the final state has no DELETE policy on plan_item_completions", () => {
    // A historical migration created "plan_completions delete own"; phase-1
    // drops it. Guard: the most recent action on that policy name must be a DROP.
    const lastCreate = migrationsSql.lastIndexOf(
      'CREATE POLICY "plan_completions delete own"',
    );
    const lastDrop = migrationsSql.lastIndexOf(
      'DROP POLICY IF EXISTS "plan_completions delete own"',
    );
    expect(lastDrop).toBeGreaterThan(lastCreate);
  });

  it("completeMission short-circuits on duplicate and does NOT award XP again", () => {
    // The "already done" branch is gated by a 23505 / duplicate key check;
    // the subsequent award_xp call must be inside `if (!alreadyDone)`.
    expect(serverSrc).toMatch(/alreadyDone\s*=\s*!inserted\s*&&\s*\(insErr\?\.code\s*===\s*["']23505["']/);
    const idx = serverSrc.indexOf("if (!alreadyDone) {");
    expect(idx).toBeGreaterThan(0);
    const block = serverSrc.slice(idx, idx + 1200);
    expect(block).toMatch(/award_xp/);
    // The early-return path before this block must NOT call award_xp.
    const earlyReturn = serverSrc.slice(
      serverSrc.indexOf("const alreadyDone"),
      idx,
    );
    expect(earlyReturn).not.toMatch(/award_xp/);
  });

  it("legacy togglePlanItem refuses to untick a completed mission", () => {
    expect(serverSrc).toMatch(
      /if\s*\(!data\.done\)[\s\S]{0,200}Missions cannot be unticked once completed/,
    );
  });
});

describe("Weekly Mission Engine — auth-lapse hardening", () => {
  it("keeps write-side mission completion protected with requireSupabaseAuth", () => {
    expect(serverSrc).toMatch(
      /export const completeMission\s*=\s*createServerFn[\s\S]{0,500}\.middleware\(\[requireSupabaseAuth\]\)/,
    );
  });

  it("keeps read-side plan functions on soft inline auth to avoid blank-screen 401s", () => {
    for (const name of ["getAiIdentityPlan", "getPlanCompletions"]) {
      const idx = serverSrc.indexOf(`export const ${name}`);
      expect(idx).toBeGreaterThan(0);
      const block = serverSrc.slice(idx, idx + 1800);
      expect(block).toMatch(/getRequest/);
      expect(block).toMatch(/authorization/);
      expect(block).not.toMatch(/\.middleware\(\[requireSupabaseAuth\]\)/);
    }
    expect(serverSrc).toMatch(/source:\s*["']signed-out["']/);
    expect(serverSrc).toMatch(/const empty\s*=\s*\{\s*weekStart:\s*ws,\s*items:\s*\[\]/);
  });

  it("weekly_plans / weekly_milestone_unlocks reads are scoped to auth.uid()", () => {
    expect(migrationsSql).toMatch(
      /CREATE\s+POLICY\s+"weekly_plans read own"[\s\S]+auth\.uid\(\)\s*=\s*user_id/i,
    );
    expect(migrationsSql).toMatch(
      /CREATE\s+POLICY\s+"weekly_milestone_unlocks read own"[\s\S]+auth\.uid\(\)\s*=\s*user_id/i,
    );
  });

  it("week_start is derived server-side from weekStartIso (clients cannot forge week)", () => {
    // completeMission and getPlanCompletions must both compute `const ws = weekStartIso();`
    // — never accept a week_start input from the client.
    const completeIdx = serverSrc.indexOf("export const completeMission");
    const completeBlock = serverSrc.slice(completeIdx, completeIdx + 2000);
    expect(completeBlock).toMatch(/const\s+ws\s*=\s*weekStartIso\(\)/);
    expect(completeBlock).not.toMatch(/data\.week_start/);

    const readIdx = serverSrc.indexOf("export const getPlanCompletions");
    const readBlock = serverSrc.slice(readIdx, readIdx + 1200);
    expect(readBlock).toMatch(/const\s+ws\s*=\s*weekStartIso\(\)/);
  });
});
