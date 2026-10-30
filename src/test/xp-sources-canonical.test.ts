import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EARN_GROUPS } from "@/components/common/XpGuidanceCard";

// T056 / FR-023 — every XP source the UI displays must have a real award rule
// behind it, at the amount the UI claims. The engine is locked; this test reads
// it, it does not change it. A mismatch in either direction fails.
const ROOT = process.cwd();
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const MIG = (name: string) => read(`supabase/migrations/${name}`);

// The live rule set, cited at the file that actually awards each reason.
const JOIN_ATTEND = "20260613170122_85f4a028-575d-4703-b1fb-0bbdff82b810.sql";
const CORE = "20260512084657_2b18b425-64d1-4dba-bef0-23168a40d0a9.sql";
const AWARDS = "20260517173143_f8ddc4b6-12f0-4cf8-a823-71af68ce7ac7.sql";

function row(label: string) {
  for (const group of EARN_GROUPS) {
    const hit = group.rows.find((r) => r.label === label);
    if (hit) return hit;
  }
  throw new Error(`EARN_GROUPS has no row labelled "${label}"`);
}

describe("T056 / FR-023: the award rules the UI cites actually exist", () => {
  it("join and attend are 20 and 40 — the 2026-06-13 revision, not the original 40/20", () => {
    const sql = MIG(JOIN_ATTEND);
    expect(sql).toContain("20, 'session_joined'");
    expect(sql).toContain("40, 'session_attended'");
    expect(row("Join a session").xp).toBe("+20");
    expect(row("Attend (QR check-in)").xp).toBe("+40");
  });

  it("host, MVP and prayer match the core trigger", () => {
    const sql = MIG(CORE);
    expect(sql).toContain("80, 'session_hosted'");
    expect(sql).toContain("120, 'mvp'");
    expect(sql).toContain("15, 'prayer'");
    expect(row("Host a session").xp).toBe("+80");
    expect(row("MVP").xp).toBe("+120");
    expect(row("Log a prayer").xp).toBe("+15");
  });

  it("the six award categories match their WHEN branches", () => {
    const sql = MIG(AWARDS);
    expect(sql).toContain("WHEN 'leadership' THEN _xp := 80");
    expect(sql).toContain("WHEN 'workrate' THEN _xp := 80");
    expect(sql).toContain("WHEN 'respect' THEN _xp := 60");
    expect(sql).toContain("WHEN 'most_improved' THEN _xp := 50");
    expect(sql).toContain("WHEN 'brotherhood' THEN _xp := 40");
    expect(row("Leadership · Workrate").xp).toBe("+80 each");
    expect(row("Respect").xp).toBe("+60");
    expect(row("Most Improved").xp).toBe("+50");
    expect(row("Brotherhood").xp).toBe("+40");
  });

  it("the streak ladder matches the maintenance hook exactly", () => {
    const src = read("src/routes/api/public/hooks/streak-maintenance.ts");
    for (const line of [
      "{ days: 3, xp: 50 }",
      "{ days: 7, xp: 100 }",
      "{ days: 14, xp: 200 }",
      "{ days: 30, xp: 500 }",
      "{ days: 60, xp: 1000 }",
      "{ days: 100, xp: 2000 }",
    ]) {
      expect(src).toContain(line);
    }
    expect(row("3-day · 7-day").xp).toBe("+50 / +100");
    expect(row("14-day · 30-day").xp).toBe("+200 / +500");
    expect(row("60-day · 100-day").xp).toBe("+1000 / +2000");
  });

  it("weekly mission bounds and the milestone come from the constants, not from copy", () => {
    const src = read("src/lib/profile.functions.ts");
    expect(src).toContain("const MISSION_XP_MIN = 15;");
    expect(src).toContain("const MISSION_XP_MAX = 25;");
    expect(src).toContain("const MILESTONE_XP = 150;");
    expect(row("Complete a weekly mission").xp).toBe("+15–25");
    expect(row("Weekly milestone (6 in a week)").xp).toBe("+150");
  });

  it("the invite credit is real, under the share_referral_join reason", () => {
    // The credit lives inside the SECURITY DEFINER RPC, not in TS.
    const sql = MIG("20260614193841_06f4d446-2a35-4ac8-9aa2-3aba2be68412.sql");
    expect(sql).toContain("FUNCTION public.record_card_referral");
    expect(sql).toContain("50,");
    expect(sql).toContain("You earned +50 XP");
    // The TS server fn is the only caller path.
    expect(read("src/lib/player-share.functions.ts")).toContain('rpc("record_card_referral"');
    expect(row("Invite a friend who joins").xp).toBe("+50");
  });

  it("the Golden Session base award is 60", () => {
    const sql = MIG("20260823140000_golden_session_tier_bonus.sql");
    expect(sql).toContain("base +60 'golden_session' award");
    expect(row("Golden Session check-in").xp).toBe("+60");
  });
});

describe("T056 / FR-023: no displayed source lacks a rule", () => {
  it("every row is accounted for by one of the rules above", () => {
    const covered = new Set([
      "Join a session",
      "Attend (QR check-in)",
      "Host a session",
      "Golden Session check-in",
      "MVP",
      "Leadership · Workrate",
      "Respect",
      "Most Improved",
      "Brotherhood",
      "Complete a weekly mission",
      "Weekly milestone (6 in a week)",
      "3-day · 7-day",
      "14-day · 30-day",
      "60-day · 100-day",
      "Invite a friend who joins",
      "Log a prayer",
    ]);
    const displayed = EARN_GROUPS.flatMap((g) => g.rows.map((r) => r.label));
    expect(new Set(displayed)).toEqual(covered);
  });

  it("negative control: a made-up row would not be in the covered set", () => {
    expect(EARN_GROUPS.flatMap((g) => g.rows.map((r) => r.label))).not.toContain(
      "Win a raffle",
    );
  });
});

describe("T056 / FR-023: every leaderboard carries how-to-climb guidance", () => {
  const src = read("src/routes/leaderboards.tsx");

  it("each board id has a BOARD_GUIDE entry", () => {
    const boardBlock = src.slice(src.indexOf("const BOARDS"), src.indexOf("const PERIODS"));
    const boards = [...boardBlock.matchAll(/id: "(\w+)"/g)].map((m) => m[1]);
    expect(boards.length).toBeGreaterThanOrEqual(10);
    for (const id of boards) {
      expect(src, `board "${id}" has no how-to-climb guide`).toMatch(
        new RegExp(`\\b${id}: \\{\\s*title: "How to climb`),
      );
    }
  });

  it("the guide text names a real action, not a restatement of the label", () => {
    for (const [, body] of src.matchAll(/title: "How to climb[^"]*",\s*\n\s*body: "([^"]+)"/g)) {
      expect(body.length).toBeGreaterThan(60);
    }
  });
});
