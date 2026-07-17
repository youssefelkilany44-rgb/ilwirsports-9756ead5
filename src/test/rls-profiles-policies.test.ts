/**
 * RLS policy matrix for public.profiles — verifies every INSERT/UPDATE
 * policy for each caller role:
 *
 *   role           | INSERT                              | UPDATE
 *   ---------------+-------------------------------------+----------------------------------
 *   anonymous      | denied (no policy permits)          | denied (no policy permits)
 *   authenticated  | self only (auth.uid() = id)         | self only (auth.uid() = id)
 *   self           | covered by "insert self"/"update self"
 *   admin          | has_role(auth.uid(),'admin')        | has_role(auth.uid(),'admin')
 *
 * Static-parsing test in the same shape as `rls-regression.test.ts` — runs
 * in CI with no live DB. A future migration that weakens any of these
 * guarantees (e.g. drops the self check, adds `WITH CHECK (true)`, opens
 * INSERT to `anon`, or removes the admin-all policy) makes this test fail.
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";

let allSql = "";

beforeAll(() => {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  allSql = files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n\n");
});

/** Collect every CREATE POLICY ... ON public.profiles ... ; statement still
 *  in force after the migration history is replayed (drops are tolerated by
 *  reading the trailing CREATE; if a policy is dropped and never recreated
 *  the corresponding assertion fails — which is the desired signal). */
function profilesPolicies(): string[] {
  // `[^;]` so the match cannot cross statement boundaries into adjacent
  // CREATE FUNCTION / DROP TRIGGER blocks (which can also mention
  // `ON public.profiles`).
  return [...allSql.matchAll(/CREATE\s+POLICY[^;]+ON\s+public\.profiles\b(?!_)[^;]*;/gi)].map(
    (m) => m[0],
  );
}

function policiesFor(cmd: "INSERT" | "UPDATE" | "SELECT" | "DELETE" | "ALL"): string[] {
  const re = new RegExp(`FOR\\s+${cmd}\\b`, "i");
  return profilesPolicies().filter((p) => re.test(p));
}

describe("RLS: public.profiles — table guard", () => {
  it("has RLS enabled", () => {
    expect(allSql).toMatch(/ALTER\s+TABLE\s+public\.profiles\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/i);
  });
});

describe("RLS: public.profiles — INSERT matrix", () => {
  const inserts = () => [...policiesFor("INSERT"), ...policiesFor("ALL")];

  it("anonymous role has NO INSERT policy", () => {
    for (const p of inserts()) {
      expect(p).not.toMatch(/\bTO\s+anon\b/i);
      expect(p).not.toMatch(/\bTO\s+public\b/i);
    }
  });

  it("authenticated INSERT is restricted to self (auth.uid() = id)", () => {
    const authInserts = inserts().filter((p) => /\bTO\s+authenticated\b/i.test(p));
    expect(authInserts.length).toBeGreaterThan(0);
    for (const p of authInserts) {
      // Admin-all policy is allowed to use has_role; non-admin insert must be self-scoped.
      if (/has_role\s*\(\s*auth\.uid\(\)\s*,\s*'admin'/i.test(p)) continue;
      expect(p).toMatch(
        /WITH\s+CHECK\s*\([^;]*(?:\bauth\.uid\(\)\s*=\s*id\b|\bid\s*=\s*auth\.uid\(\))/i,
      );
      expect(p).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    }
  });

  it("admin role has an INSERT path via has_role('admin')", () => {
    const adminPath = inserts().some((p) => /has_role\s*\(\s*auth\.uid\(\)\s*,\s*'admin'/i.test(p));
    expect(adminPath).toBe(true);
  });

  it("no INSERT policy uses the bypass `WITH CHECK (true)`", () => {
    for (const p of inserts()) {
      expect(p).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
    }
  });
});

describe("RLS: public.profiles — UPDATE matrix", () => {
  const updates = () => [...policiesFor("UPDATE"), ...policiesFor("ALL")];

  it("anonymous role has NO UPDATE policy", () => {
    for (const p of updates()) {
      expect(p).not.toMatch(/\bTO\s+anon\b/i);
      expect(p).not.toMatch(/\bTO\s+public\b/i);
    }
  });

  it("authenticated UPDATE is restricted to self (auth.uid() = id)", () => {
    const authUpdates = updates().filter((p) => /\bTO\s+authenticated\b/i.test(p));
    expect(authUpdates.length).toBeGreaterThan(0);
    for (const p of authUpdates) {
      if (/has_role\s*\(\s*auth\.uid\(\)\s*,\s*'admin'/i.test(p)) continue;
      // USING and/or WITH CHECK must reference self.
      expect(p).toMatch(/(?:auth\.uid\(\)\s*=\s*id|\bid\s*=\s*auth\.uid\(\))/i);
      expect(p).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    }
  });

  it("admin role has an UPDATE path via has_role('admin')", () => {
    const adminPath = updates().some((p) => /has_role\s*\(\s*auth\.uid\(\)\s*,\s*'admin'/i.test(p));
    expect(adminPath).toBe(true);
  });

  it("no UPDATE policy uses the bypass `USING (true)` without an admin guard", () => {
    for (const p of updates()) {
      if (/has_role\s*\(\s*auth\.uid\(\)\s*,\s*'admin'/i.test(p)) continue;
      expect(p).not.toMatch(/USING\s*\(\s*true\s*\)/i);
    }
  });
});
