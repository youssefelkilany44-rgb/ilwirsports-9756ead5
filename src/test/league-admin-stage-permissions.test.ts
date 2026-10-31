/**
 * Spec 024 T041 (US6) — each League Admin stage action needs its own stage bit (FR-025, SC-005).
 * The server re-checks is_league_staff(league, stage) in SQL; this test pins the client mirror
 * and proves a stage with no bit or no wiring never offers a write.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { STAFF_STAGE_KEYS, type LeagueStaffGrant } from "@/lib/leagues/staff-stages";
import { stageAccess, WIRED_STAGES } from "@/components/leagues/admin/stage-model";

const L1 = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-10-26T12:00:00Z");

function grant(stages: string[]): LeagueStaffGrant {
  return { league_id: L1, stages, expires_at: null, revoked_at: null };
}

describe("T041 a stage action needs its own bit", () => {
  it.each(STAFF_STAGE_KEYS)("%s is read-only without its bit", (stage) => {
    const others = STAFF_STAGE_KEYS.filter((s) => s !== stage) as string[];
    const result = stageAccess(stage, [grant(others)], L1, NOW, ["setup", "teams", "fixtures", "results", "disputes", "media", "close"]);
    expect(result).toEqual({ access: "read_only", reason: "no_grant_for_stage" });
  });

  it("with no grant at all every stage is read-only", () => {
    for (const stage of STAFF_STAGE_KEYS) {
      expect(stageAccess(stage, [], L1, NOW, [...STAFF_STAGE_KEYS]).access).toBe("read_only");
    }
  });
});

describe("T041 a granted stage is still read-only until its write path is league-scoped", () => {
  it("media, results and disputes are wired; a grant alone never opens another stage", () => {
    expect(WIRED_STAGES).toEqual(["media", "results", "disputes"]);
    const result = stageAccess("setup", [grant(["setup"])], L1, NOW);
    expect(result).toEqual({ access: "read_only", reason: "wiring_pending" });
  });

  it("a granted and wired stage becomes editable", () => {
    expect(stageAccess("teams", [grant(["teams"])], L1, NOW, ["teams"])).toEqual({ access: "editable" });
  });

  it.each(["results", "disputes"] as const)(
    "%s is editable when its bit is granted and the stage is wired",
    (stage) => {
      expect(stageAccess(stage, [grant([stage])], L1, NOW)).toEqual({ access: "editable" });
    },
  );
});

describe("T041 the admin route mounts the panels it marks wired", () => {
  it("passes leagueId and mediaFixtures to LeagueAdminShell", () => {
    const route = readFileSync("src/routes/leagues.$leagueId.admin.tsx", "utf8");
    expect(route).toMatch(/<LeagueAdminShell[\s\S]{0,300}?leagueId=\{leagueId\}/);
    expect(route).toMatch(/<LeagueAdminShell[\s\S]{0,300}?mediaFixtures=\{/);
  });
});
