/**
 * 026 N1 / T012 — the club honours read must keep working for signed-out
 * visitors.
 *
 * The policy on `public.club_honours` has always been `USING (true)`, but
 * migration `20260904030700` created the policy and revoked writes without ever
 * GRANTing SELECT. RLS allows a row; the grant is what allows the statement. A
 * signed-out visitor therefore got a permission error where the club page shows
 * its honours — fixed live on 2026-10-28 by `20261028090100`.
 *
 * This pins the grant and the read together, because either half going missing
 * reproduces the same empty club page.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const GRANT = read("supabase/migrations/20261028090100_club_honours_read_grants.sql");
const POLICY = read("supabase/migrations/20260904030700_club_honours.sql");
const CLUBS = read("src/lib/clubs.functions.ts");

describe("club_honours is readable by the public", () => {
  it("grants SELECT to anon and authenticated", () => {
    expect(GRANT).toMatch(/GRANT SELECT ON TABLE public\.club_honours TO anon, authenticated;/);
  });

  it("grants the service role the full table", () => {
    expect(GRANT).toMatch(/GRANT ALL ON TABLE public\.club_honours TO service_role;/);
  });

  it("keeps the public SELECT policy it pairs with", () => {
    expect(POLICY).toContain("Public read club honours");
    expect(POLICY).toMatch(/USING \(true\)/);
  });

  it("revokes writes from the public roles", () => {
    expect(POLICY).toMatch(/REVOKE (INSERT|UPDATE|DELETE|ALL)/);
  });
});

describe("the club page reads honours", () => {
  it("queries club_honours", () => {
    expect(CLUBS).toContain('.from("club_honours")');
  });

  it("reads it inside getClubDetail, not some unused helper", () => {
    const start = CLUBS.indexOf("export const getClubDetail");
    expect(start).toBeGreaterThan(-1);
    const after = CLUBS.slice(start);
    const end = after.indexOf("\nexport const ");
    const body = end === -1 ? after : after.slice(0, end);
    expect(body).toContain('.from("club_honours")');
  });
});
