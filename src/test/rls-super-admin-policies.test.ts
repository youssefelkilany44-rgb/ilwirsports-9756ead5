/**
 * RLS regression — super_admin policies.
 *
 * Goal: prevent two classes of regressions in future migrations:
 *  1. Cross-user data exposure: a super_admin policy must never be paired
 *     with an `anon` grant on the same table or a USING(true) policy that
 *     leaks rows to non-staff callers.
 *  2. Role escalation: any policy that mentions `super_admin` writes must
 *     gate the WITH CHECK / USING on `has_role(auth.uid(), 'super_admin')`
 *     or `is_staff(auth.uid())`, never on a column the caller controls
 *     (e.g. `WITH CHECK (role = 'super_admin')`).
 *
 * The test scans the committed SQL — no live DB connection — so it stays
 * deterministic in CI and fails the PR if a regression is introduced.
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

function policiesMentioning(needle: RegExp): string[] {
  // Greedy match between CREATE POLICY and the terminating semicolon.
  const re = /CREATE\s+POLICY[\s\S]*?;/gi;
  return [...allSql.matchAll(re)].map((m) => m[0]).filter((p) => needle.test(p));
}

describe("RLS regression: super_admin", () => {
  it("super_admin policies never include USING (true) or WITH CHECK (true)", () => {
    const policies = policiesMentioning(/super_admin/i);
    for (const p of policies) {
      expect(p, `Permissive USING(true) on super_admin policy:\n${p}`).not.toMatch(
        /USING\s*\(\s*true\s*\)/i,
      );
      expect(
        p,
        `Permissive WITH CHECK(true) on super_admin policy:\n${p}`,
      ).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    }
  });

  it("policies referencing super_admin scope via has_role()/is_staff()", () => {
    const policies = policiesMentioning(/super_admin/i);
    expect(policies.length).toBeGreaterThan(0);
    for (const p of policies) {
      expect(
        p,
        `super_admin reference must flow through has_role()/is_staff()/auth.uid():\n${p}`,
      ).toMatch(/has_role\s*\(|is_staff\s*\(|auth\.uid\s*\(/i);
    }
  });

  it("super_admin gates never compare to a client-supplied column literal", () => {
    // Catch role-escalation footguns like
    //   WITH CHECK (role = 'super_admin')
    // where the caller can self-assign super_admin by writing the column.
    const policies = policiesMentioning(/super_admin/i);
    for (const p of policies) {
      const literalRole = /role\s*=\s*'super_admin'/i.test(p);
      const gatedByHasRole = /has_role\s*\([^)]*super_admin/i.test(p);
      if (literalRole) {
        expect(
          gatedByHasRole,
          `Policy compares column 'role' to literal 'super_admin' without\n` +
            `a has_role() gate — caller could self-assign:\n${p}`,
        ).toBe(true);
      }
    }
  });

  it("user_roles writes (where super_admin can be granted) are NEVER permissive client policies", () => {
    const all = [...allSql.matchAll(/CREATE\s+POLICY[\s\S]*?;/gi)].map((m) => m[0]);
    const writes = all.filter(
      (p) =>
        /ON\s+public\.user_roles\b/i.test(p) &&
        /FOR\s+(INSERT|UPDATE|DELETE|ALL)\b/i.test(p),
    );

    for (const p of writes) {
      expect(p, `Permissive write on user_roles:\n${p}`).not.toMatch(
        /WITH\s+CHECK\s*\(\s*true\s*\)|USING\s*\(\s*true\s*\)/i,
      );
      // Writes must flow through service_role or a staff guard.
      expect(p).toMatch(/service_role|has_role\s*\(|is_staff\s*\(/i);
    }
  });

  it("no anon GRANT on user_roles (super_admin grants would leak)", () => {
    const re = /GRANT[^;]*\b(?:SELECT|ALL)\b[^;]*ON[^;]*public\.user_roles[^;]*TO[^;]*\banon\b/gi;
    expect([...allSql.matchAll(re)].length).toBe(0);
  });
});
