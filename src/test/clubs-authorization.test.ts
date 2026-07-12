import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("src/lib/clubs.functions.ts", "utf8");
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

  it("uses owner-only RLS so club deletes cannot match another user's rows", () => {
    expect(latestPolicy).toMatch(/CREATE POLICY "clubs delete own allow"/);
    expect(latestPolicy).toMatch(/CREATE POLICY "clubs delete own guard"/);
    expect(latestPolicy).toMatch(/AS RESTRICTIVE/);
    expect(latestPolicy).toMatch(/FOR DELETE\s+TO authenticated/i);
    expect(latestPolicy).toContain("USING (owner_id = auth.uid())");
  });
});
