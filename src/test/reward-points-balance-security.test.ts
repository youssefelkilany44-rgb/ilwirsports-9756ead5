import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20260720193000_reward_points_balance_least_privilege.sql",
  ),
  "utf8",
);

describe("reward points balance least privilege", () => {
  it("removes direct client access to the aggregate view", () => {
    expect(sql).toMatch(/REVOKE ALL ON public\.reward_points_balance FROM anon, authenticated/i);
    expect(sql).not.toMatch(/GRANT SELECT ON public\.reward_points_balance TO authenticated/i);
  });

  it("returns only the caller's scalar balance through a pinned definer function", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.get_my_reward_points_balance()");
    expect(sql).toContain("SECURITY DEFINER");
    expect(sql).toContain("SET search_path = public, pg_temp");
    expect(sql).toMatch(/WHERE user_id = \(SELECT auth\.uid\(\)\)/i);
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.get_my_reward_points_balance\(\) TO authenticated, service_role/i,
    );
  });
});
