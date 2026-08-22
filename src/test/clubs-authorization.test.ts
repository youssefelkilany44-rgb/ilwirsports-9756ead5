import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("src/lib/clubs.functions.ts", "utf8");
const feesSource = readFileSync("src/lib/club-fees.functions.ts", "utf8");
const latestPolicy = readFileSync(
  "supabase/migrations/20260603103532_eb8e6f41-12d3-42a6-a51e-5051faf67b7d.sql",
  "utf8",
);

describe("club authorization guards", () => {
  it("keeps server-side list endpoints scoped to the authenticated user memberships", () => {
    expect(source).toContain("export const listMyClubs");
    expect(source).toContain("export const listClubs");
    expect(source).toContain('.from("club_members")');
    expect(source).toContain('.eq("user_id", userId)');
  });

  it("forces create/delete through the current authenticated user's owner_id", () => {
    expect(source).toContain("owner_id: userId");
    expect(source).toContain("export const deleteClub");
    expect(source).toContain("club.owner_id !== userId");
    expect(source).toContain('.eq("owner_id", userId)');
  });

  it("fails closed on announcement delete when RLS matches zero rows", () => {
    // deleteAnnouncement runs through the user-scoped client; RLS restricts the
    // delete to club admins. A non-admin matches 0 rows — the endpoint must
    // surface that as an error, not a false { ok: true }.
    expect(source).toContain("export const deleteAnnouncement");
    expect(source).toMatch(/\.delete\(\{ count: "exact" \}\)[\s\S]*\.eq\("id", data\.id\)/);
    expect(source).toMatch(/if \(!count\)[\s\S]*throw new Error/);
  });

  it("fails closed on membership-plan delete when RLS matches zero rows", () => {
    expect(feesSource).toContain("export const deleteClubPlan");
    expect(feesSource).toMatch(/\.delete\(\{ count: "exact" \}\)[\s\S]*\.eq\("id", data\.id\)/);
    expect(feesSource).toMatch(/if \(!count\)[\s\S]*throw new Error/);
  });

  it("uses owner-only RLS so club deletes cannot match another user's rows", () => {
    expect(latestPolicy).toMatch(/CREATE POLICY "clubs delete own allow"/);
    expect(latestPolicy).toMatch(/CREATE POLICY "clubs delete own guard"/);
    expect(latestPolicy).toMatch(/AS RESTRICTIVE/);
    expect(latestPolicy).toMatch(/FOR DELETE\s+TO authenticated/i);
    expect(latestPolicy).toContain("USING (owner_id = auth.uid())");
  });
});
