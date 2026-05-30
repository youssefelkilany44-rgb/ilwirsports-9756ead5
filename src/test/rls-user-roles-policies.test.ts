/**
 * RLS regression — user_roles table.
 *
 * Posture:
 *  - RLS is ENABLED on public.user_roles.
 *  - No permissive policy may expose other users' role assignments to anon
 *    or to arbitrary authenticated callers. With RLS enabled and no SELECT
 *    policy granting wider access, PostgREST returns zero rows to both anon
 *    and authenticated requests — which is the desired secure default.
 *  - The app reads user_roles server-side via supabaseAdmin (service_role),
 *    which legitimately bypasses RLS. Browser-side reads must NOT leak.
 *
 * If any future migration adds a permissive policy (USING (true), or one
 * that does not scope to auth.uid() / is_staff(auth.uid())), this test
 * makes that regression visible at PR time.
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";

let allSql = "";

beforeAll(() => {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  allSql = files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n\n");
});

describe("RLS regression: user_roles", () => {
  it("has RLS enabled in migration history", () => {
    expect(allSql).toMatch(/user_roles\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  });

  it("never grants anon SELECT (anon role must see zero rows)", () => {
    // No GRANT SELECT ... TO anon on user_roles
    const re = /GRANT[^;]*SELECT[^;]*ON[^;]*public\.user_roles[^;]*TO[^;]*\banon\b/gi;
    const matches = [...allSql.matchAll(re)];
    expect(matches.length).toBe(0);
  });

  it("any SELECT policy is scoped to self or is_staff(), never USING (true)", () => {
    const selectPolicies = [
      ...allSql.matchAll(
        /CREATE\s+POLICY[^;]*ON\s+public\.user_roles[^;]*FOR\s+SELECT[^;]*;/gi,
      ),
    ].map((m) => m[0]);

    for (const p of selectPolicies) {
      expect(p, `Permissive USING(true) policy detected: ${p}`).not.toMatch(
        /USING\s*\(\s*true\s*\)/i,
      );
      expect(
        p,
        `SELECT policy must scope to auth.uid() or is_staff(): ${p}`,
      ).toMatch(/auth\.uid\(\)|is_staff\s*\(/i);
    }
  });

  it("never exposes a permissive client INSERT/UPDATE/DELETE policy", () => {
    const writePolicies = [
      ...allSql.matchAll(
        /CREATE\s+POLICY[^;]*ON\s+public\.user_roles[^;]*FOR\s+(INSERT|UPDATE|DELETE)[^;]*;/gi,
      ),
    ].map((m) => m[0]);

    for (const p of writePolicies) {
      expect(p, `Permissive write policy detected: ${p}`).not.toMatch(
        /WITH\s+CHECK\s*\(\s*true\s*\)|USING\s*\(\s*true\s*\)/i,
      );
      // Writes must either be service-role only or self-scoped.
      expect(p).toMatch(/auth\.uid\(\)|service_role|is_staff\s*\(/i);
    }
  });
});
