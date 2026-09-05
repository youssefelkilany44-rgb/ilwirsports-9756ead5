import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

describe("P1 & P2: Security Hardening Migrations (Band 02)", () => {
  const p1Path = resolve(
    process.cwd(),
    "supabase/migrations/20260905020000_secdef_search_path_hardening.sql",
  );
  const p2Path = resolve(
    process.cwd(),
    "supabase/migrations/20260905020150_tighten_league_roster_rls.sql",
  );
  const seasonCloseJobsPath = resolve(
    process.cwd(),
    "supabase/migrations/20260904020100_season_close_jobs_rls.sql",
  );

  it("P1 migration exists in A2 band 02 (20260905020000)", () => {
    expect(existsSync(p1Path)).toBe(true);
    const sql = readFileSync(p1Path, "utf-8");

    // Must set search_path on 30 functions
    const alterCount = (sql.match(/ALTER FUNCTION IF EXISTS/g) ?? []).length;
    expect(alterCount).toBe(30);

    // Every statement must pin search_path to public, pg_temp
    const searchPathCount = (
      sql.match(/SET search_path = public, pg_temp;/g) ?? []
    ).length;
    expect(searchPathCount).toBe(30);

    // Key sensitive functions included
    expect(sql).toContain("create_notification");
    expect(sql).toContain("orders_recompute_totals");
    expect(sql).toContain("create_profile_private");
    expect(sql).toContain("realtime_topic_authorized");
    expect(sql).toContain("admin_revoke_membership");
    expect(sql).toContain("guard_participant_payment_update");
  });

  // Renamed from 20260905020100 to 20260905020150: two migrations had landed on
  // the same 20260905020100 prefix (this one and season_close_jobs_rls_guard),
  // and a shared prefix leaves the apply order undefined.
  it("P2 migration exists in A2 band 02 (20260905020150)", () => {
    expect(existsSync(p2Path)).toBe(true);
    const sql = readFileSync(p2Path, "utf-8");

    // Revokes anon
    expect(sql).toContain("REVOKE ALL ON public.league_team_players FROM anon, PUBLIC;");

    // Tightened authenticated policy
    expect(sql).toContain("DROP POLICY IF EXISTS \"league roster read\" ON public.league_team_players;");
    expect(sql).toContain("CREATE POLICY \"league roster read\"");
    expect(sql).toContain("TO authenticated");

    // Negative control: must NOT grant select to anon
    expect(sql).not.toContain("GRANT SELECT ON public.league_team_players TO anon;");
  });

  it("season_close_jobs RLS migration uses A2 band 02 (20260904020100)", () => {
    expect(existsSync(seasonCloseJobsPath)).toBe(true);
    const sql = readFileSync(seasonCloseJobsPath, "utf-8");
    expect(sql).toContain("ALTER TABLE public.season_close_jobs ENABLE ROW LEVEL SECURITY;");
    expect(sql).toContain("season_close_jobs_service_role_all");
    expect(sql).toContain("season_close_jobs_admin_all");
  });
});
