import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = readFileSync("src/lib/clubs.functions.ts", "utf8");
const latestPolicy = readFileSync(
  "supabase/migrations/20260603102832_9ddf781a-ea78-45dc-884e-c57c7089cc3c.sql",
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
    expect(source).toContain('club.owner_id !== userId');
    expect(source).toContain('.eq("owner_id", userId)');
  });

  it("uses restrictive RLS so club deletes cannot match another user's rows", () => {
    expect(latestPolicy).toMatch(/CREATE POLICY "clubs delete own only"/);
    expect(latestPolicy).toMatch(/AS RESTRICTIVE/);
    expect(latestPolicy).toMatch(/FOR DELETE\s+TO authenticated/i);
    expect(latestPolicy).toContain("USING (owner_id = auth.uid())");
  });
});