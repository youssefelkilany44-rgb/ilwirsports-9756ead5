/**
 * Concurrency invariants for Weekly Mission Engine.
 *
 * These tests guard against:
 *  1. Two simultaneous completeMission requests for the same mission ever
 *     awarding XP twice (UNIQUE constraint + alreadyDone branch).
 *  2. Two simultaneous "6th mission" completions unlocking the milestone
 *     more than once (UNIQUE(user_id, week_start) on weekly_milestone_unlocks
 *     + xp_events idempotency on the milestone award).
 *  3. UI cannot enqueue a second mutation while the first is in flight
 *     (button is disabled the moment the user taps, before the server replies).
 *  4. The gold milestone banner does not re-animate / re-toast on refresh
 *     or back navigation — entry animation is gated on a per-week "seen" flag.
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";

let serverSrc = "";
let routeSrc = "";
let migrationsSql = "";

beforeAll(() => {
  serverSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/profile.functions.ts"), "utf8");
  routeSrc = fs.readFileSync(path.join(process.cwd(), "src/routes/_tabs.profile.tsx"), "utf8");
  const dir = path.join(process.cwd(), "supabase", "migrations");
  migrationsSql = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => fs.readFileSync(path.join(dir, f), "utf8"))
    .join("\n\n");
});

describe("concurrent completeMission — no double XP award", () => {
  it("plan_item_completions has UNIQUE(user_id, week_start, category, title)", () => {
    // The DB-level guarantee: two concurrent inserts for the same mission
    // can never both succeed. The loser receives error code 23505.
    expect(migrationsSql).toMatch(
      /plan_item_completions[\s\S]+UNIQUE\s*\(\s*user_id\s*,\s*week_start\s*,\s*category\s*,\s*title\s*\)/i,
    );
  });

  it("23505 / duplicate-key short-circuits BEFORE award_xp is called", () => {
    // alreadyDone is computed from insErr.code === '23505'; the award_xp
    // call must live inside `if (!alreadyDone)` so a duplicate insert
    // returns ok:true with xpAwarded:0 instead of granting XP twice.
    expect(serverSrc).toMatch(
      /alreadyDone\s*=\s*!inserted\s*&&\s*\(insErr\?\.code\s*===\s*["']23505["']/,
    );
    const guardIdx = serverSrc.indexOf("if (!alreadyDone) {");
    expect(guardIdx).toBeGreaterThan(0);
    const beforeGuard = serverSrc.slice(
      serverSrc.indexOf("export const completeMission"),
      guardIdx,
    );
    // No award_xp before the duplicate check.
    expect(beforeGuard).not.toMatch(/award_xp/);
  });

  it("xpAwarded defaults to 0 so duplicate inserts report no XP gained", () => {
    const fnIdx = serverSrc.indexOf("export const completeMission");
    const fnBlock = serverSrc.slice(fnIdx, fnIdx + 6000);
    expect(fnBlock).toMatch(/let\s+xpAwarded\s*=\s*0/);
    // Server-authoritative amount: the award draws from the stored plan
    // (missionXp), never from the client-supplied data.xp.
    expect(fnBlock).toMatch(/_amount:\s*missionXp/);
    expect(fnBlock).not.toMatch(/_amount:\s*data\.xp/);
  });

  it("unknown missions fail closed with zero XP (no client-minted award)", () => {
    const fnIdx = serverSrc.indexOf("export const completeMission");
    const fnBlock = serverSrc.slice(fnIdx, fnIdx + 6000);
    expect(fnBlock).toMatch(/missionXp == null/);
    expect(fnBlock).toMatch(/Mission not found in this week's plan/);
  });
});

describe("concurrent 6th-mission completion — milestone unlocks at most once", () => {
  it("weekly_milestone_unlocks has UNIQUE(user_id, week_start)", () => {
    expect(migrationsSql).toMatch(
      /weekly_milestone_unlocks[\s\S]+UNIQUE\s*\(\s*user_id\s*,\s*week_start\s*\)/i,
    );
  });

  it("milestone award_xp only fires when the milestone insert returned a row", () => {
    // `mile && !mileErr` gates the second award_xp — so if two requests
    // race to insert the unlock, only the winner enters the branch.
    const fnIdx = serverSrc.indexOf("export const completeMission");
    const fnBlock = serverSrc.slice(fnIdx, fnIdx + 6000);
    expect(fnBlock).toMatch(/if\s*\(\s*mile\s*&&\s*!mileErr\s*\)/);
    // milestoneUnlocked is set ONLY inside that gated block.
    const guardIdx = fnBlock.indexOf("if (mile && !mileErr)");
    const beforeGuard = fnBlock.slice(0, guardIdx);
    expect(beforeGuard).not.toMatch(/milestoneUnlocked\s*=\s*true/);
  });

  it("milestone insert uses maybeSingle so duplicate returns null (not throw)", () => {
    const fnIdx = serverSrc.indexOf("export const completeMission");
    const fnBlock = serverSrc.slice(fnIdx, fnIdx + 6000);
    expect(fnBlock).toMatch(/weekly_milestone_unlocks[\s\S]{0,400}\.maybeSingle\(\)/);
  });
});

describe("UI — mission button disabled immediately on tap (no double-mutation)", () => {
  it("AiPlanCard tracks an in-flight `pendingKeys` set", () => {
    expect(routeSrc).toMatch(
      /const\s+\[pendingKeys,\s*setPendingKeys\]\s*=\s*useState<Set<string>>/,
    );
  });

  it("onMissionClick early-returns when the key is already pending", () => {
    // Guard against rapid double-tap queueing two mutations.
    expect(routeSrc).toMatch(/if\s*\(pendingKeys\.has\(k\)\)\s*return/);
    // And synchronously locks the key BEFORE firing the mutation.
    const clickIdx = routeSrc.indexOf("const onMissionClick");
    const block = routeSrc.slice(clickIdx, clickIdx + 800);
    const lockIdx = block.indexOf("setPendingKeys");
    const mutateIdx = block.indexOf("mutate.mutate");
    expect(lockIdx).toBeGreaterThan(0);
    expect(mutateIdx).toBeGreaterThan(lockIdx);
  });

  it("PlanColumn passes pendingKeys to disable + aria-busy the button", () => {
    expect(routeSrc).toMatch(/pendingKeys=\{pendingKeys\}/);
    expect(routeSrc).toMatch(/const\s+pending\s*=\s*pendingKeys\.has/);
    expect(routeSrc).toMatch(/const\s+locked\s*=\s*done\s*\|\|\s*pending/);
    expect(routeSrc).toMatch(/disabled=\{locked\}/);
    expect(routeSrc).toMatch(/aria-busy=\{pending\}/);
  });

  it("pendingKeys is cleared in both onSuccess and onError (no stuck-disabled state)", () => {
    const mutIdx = routeSrc.indexOf("const mutate = useMutation");
    const block = routeSrc.slice(mutIdx, mutIdx + 2400);
    // Both branches must remove the key.
    const onErrIdx = block.indexOf("onError:");
    const onSucIdx = block.indexOf("onSuccess:");
    expect(onErrIdx).toBeGreaterThan(0);
    expect(onSucIdx).toBeGreaterThan(0);
    expect(block.slice(onErrIdx, onSucIdx)).toMatch(/setPendingKeys[\s\S]{0,200}n\.delete\(/);
    expect(block.slice(onSucIdx)).toMatch(/setPendingKeys[\s\S]{0,400}n\.delete\(/);
  });
});

describe("Milestone toast + banner — no spam on refresh / back nav", () => {
  it("toast.success fires ONLY when the server confirms a fresh unlock", () => {
    // The success toast is wrapped in `if (res?.milestoneUnlocked)`, and the
    // server only returns true on the actual unlock (idempotency via UNIQUE
    // on weekly_milestone_unlocks + maybeSingle()). A subsequent refresh
    // that re-fetches getPlanCompletions does NOT route through this branch.
    // Anchor on the invariant itself (not the mutation start + a magic window,
    // which drifts whenever the optimistic-update block grows): the milestone
    // toast must live INSIDE the `if (res?.milestoneUnlocked)` guard.
    const guardIdx = routeSrc.indexOf("if (res?.milestoneUnlocked)");
    expect(guardIdx).toBeGreaterThan(-1);
    expect(routeSrc.slice(guardIdx, guardIdx + 800)).toMatch(
      /toast\.success\(\s*["']Weekly Milestone unlocked["']/,
    );
  });

  it("uses a per-week localStorage 'seen' flag to suppress the entry animation on revisit", () => {
    expect(routeSrc).toMatch(
      /milestoneStorageKey\s*=\s*\(ws:\s*string\)\s*=>\s*`ilwir\.milestone\.seen\.\$\{ws\}`/,
    );
    expect(routeSrc).toMatch(/localStorage\.setItem\(milestoneStorageKey\(ws\),\s*["']1["']\)/);
    expect(routeSrc).toMatch(/const\s+milestoneSeen\s*=\s*useMemo/);
  });

  it("MilestoneCard receives animateEntry={milestoneJustUnlocked && !milestoneSeen}", () => {
    expect(routeSrc).toMatch(
      /<MilestoneCard\s+reduced=\{!!reduced\}\s+animateEntry=\{milestoneJustUnlocked\s*&&\s*!milestoneSeen\}/,
    );
  });

  it("MilestoneCard skips entry tween when animateEntry is false (no replay on back-nav)", () => {
    // initial={false} tells framer-motion to skip the initial→animate tween.
    expect(routeSrc).toMatch(/shouldEnter\s*=\s*animateEntry\s*&&\s*!reduced/);
    expect(routeSrc).toMatch(
      /initial=\{shouldEnter\s*\?\s*\{[^}]*opacity:\s*0[^}]*\}\s*:\s*false\}/,
    );
  });
});

describe("prefers-reduced-motion audit — all Weekly Momentum FX", () => {
  it("CompletionRing gates both the stroke tween and the milestone pulse on `reduced`", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/profile/CompletionRing.tsx"),
      "utf8",
    );
    expect(src).toMatch(/useReducedMotion/);
    // Stroke transition is { duration: 0 } when reduced.
    expect(src).toMatch(/reduced\s*\?\s*\{\s*duration:\s*0\s*\}\s*:/);
    // Milestone pulse only renders when !reduced.
    expect(src).toMatch(/showMilestone\s*&&\s*!reduced/);
  });

  it("XpFlyUp short-circuits both translation AND scale when reduced", () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), "src/components/profile/XpFlyUp.tsx"),
      "utf8",
    );
    expect(src).toMatch(/useReducedMotion/);
    // initial/animate/exit branch on `reduced` — no y / scale tween.
    expect(src).toMatch(/initial=\{reduced\s*\?\s*\{\s*opacity:\s*0\s*\}\s*:/);
    expect(src).toMatch(/animate=\{reduced\s*\?\s*\{\s*opacity:\s*1\s*\}\s*:/);
    expect(src).toMatch(/exit=\{reduced\s*\?\s*\{\s*opacity:\s*0\s*\}\s*:/);
  });

  it("MilestoneCard honours reduced motion: static sheen + gated entry/celebration", () => {
    // Motion-policy update: the sheen no longer animates a sweep — it is static,
    // so there is nothing to gate there. Reduced motion is honoured by (a) the
    // entry tween via shouldEnter and (b) the celebration effect receiving the
    // `reduced` prop (which short-circuits its own animation).
    expect(routeSrc).toMatch(/Metallic sheen — static per motion policy/);
    expect(routeSrc).toMatch(/shouldEnter\s*=\s*animateEntry\s*&&\s*!reduced/);
    expect(routeSrc).toMatch(/<MilestoneCelebration\s+active=\{animateEntry\}\s+reduced=\{reduced\}/);
  });

  it("AiPlanCard mount + progress-bar width tween both gate on `reduced`", () => {
    // Outer card mount: initial={reduced ? false : ...}
    expect(routeSrc).toMatch(
      /initial=\{reduced\s*\?\s*false\s*:\s*\{\s*opacity:\s*0,\s*y:\s*6\s*\}\}/,
    );
    // Progress bar width tween: transition={reduced ? { duration: 0 } : ...}
    expect(routeSrc).toMatch(
      /transition=\{reduced\s*\?\s*\{\s*duration:\s*0\s*\}\s*:\s*\{\s*duration:\s*0\.8\s*\}\}/,
    );
  });

  it("PlanColumn tap halos + whileTap scale both gate on `reduced`", () => {
    // Tap halo only renders for !done && !reduced.
    expect(routeSrc).toMatch(/!done\s*&&\s*!reduced/);
    // whileTap is undefined when reduced or locked.
    expect(routeSrc).toMatch(/whileTap=\{reduced\s*\|\|\s*locked\s*\?\s*undefined\s*:/);
  });
});
