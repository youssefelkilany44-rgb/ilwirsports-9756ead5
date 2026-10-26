/**
 * Spec 024 T009 — static guards for league Phase A migration M1 (FR-024, FR-035, FR-037).
 *
 * Reads the M1 SQL file and asserts the safety rules from AGENTS.md and the 023 worker
 * prompt (section 1b.7 and section 4). No database is touched.
 *
 * Note on search_path: T009 text says `public, pg_temp`. The lane rule and the 023 worker
 * prompt say `pg_catalog, public`. This file follows the lane rule (`pg_catalog, public`).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const M1_PATH = "supabase/migrations/20261026140000_league_phase_a_foundation.sql";
const M1 = readFileSync(join(process.cwd(), M1_PATH), "utf8");

const PINNED_SEARCH_PATH = "SET search_path = pg_catalog, public";

/** Splits SQL into statements on `;` at line end (dollar-quoted bodies end with `$$;`). */
function functionBlocks(sql: string): string[] {
  const blocks: string[] = [];
  const re = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION[\s\S]*?\$\$\s*;/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql)) !== null) blocks.push(m[0]);
  return blocks;
}

/** Returns a list of rule violations. An empty list means the SQL passes every static rule. */
export function findProblems(rawSql: string): string[] {
  const problems: string[] = [];
  // Comments are documentation, not statements: strip `--` comments before any rule runs.
  const sql = rawSql.replace(/--[^\n]*/g, "");

  // 1. lock_timeout is set before the first DDL statement.
  const lock = sql.search(/SET\s+lock_timeout\s*=\s*'8s'\s*;/i);
  const firstDdl = sql.search(/\b(CREATE|ALTER|DROP|GRANT|REVOKE)\b/i);
  if (lock === -1) problems.push("missing SET lock_timeout = '8s'");
  else if (firstDdl !== -1 && lock > firstDdl) problems.push("lock_timeout set after first DDL");

  // 2. Every SECURITY DEFINER function pins search_path.
  const fns = functionBlocks(sql).filter((b) => /SECURITY\s+DEFINER/i.test(b));
  if (fns.length === 0) problems.push("no SECURITY DEFINER function found");
  for (const fn of fns) {
    if (!fn.includes(PINNED_SEARCH_PATH)) {
      const name = /FUNCTION\s+([\w.]+)/i.exec(fn)?.[1] ?? "?";
      problems.push(`SECURITY DEFINER ${name} lacks "${PINNED_SEARCH_PATH}"`);
    }
  }

  // 3. No permissive policy.
  if (/\busing\s*\(\s*true\s*\)/i.test(sql)) problems.push("policy with USING (true)");
  if (/\bwith\s+check\s*\(\s*true\s*\)/i.test(sql)) problems.push("policy with WITH CHECK (true)");

  // 4. No grant to anon or PUBLIC.
  if (/\bgrant\b[^;]*\bto\b[^;]*\b(anon|public)\b/i.test(sql)) problems.push("GRANT to anon or PUBLIC");

  // 5. No change to an existing policy, no destructive statements, session_participants untouched.
  if (/\balter\s+policy\b/i.test(sql)) problems.push("ALTER POLICY (existing policy changed)");
  if (/\bdrop\s+policy\b/i.test(sql)) problems.push("DROP POLICY");
  if (/\bdrop\s+(table|column|function|index|type)\b/i.test(sql)) problems.push("DROP statement");
  if (/\btruncate\b/i.test(sql)) problems.push("TRUNCATE");
  if (/\balter\s+table\s+(if\s+exists\s+)?(only\s+)?public\.session_participants\b/i.test(sql))
    problems.push("ALTER of session_participants");

  // 6. New tables have RLS on.
  for (const t of ["league_fixture_media", "league_staff_grants"]) {
    const re = new RegExp(`alter\\s+table\\s+public\\.${t}\\s+enable\\s+row\\s+level\\s+security`, "i");
    if (!re.test(sql)) problems.push(`RLS not enabled on ${t}`);
  }

  // 7. Stage allow-list has exactly the seven stages and no admin.
  const stageList = /stages\s*<@\s*array\[([^\]]*)\]/i.exec(sql)?.[1] ?? "";
  const stages = [...stageList.matchAll(/'([^']+)'/g)].map((x) => x[1]);
  const expected = ["setup", "teams", "fixtures", "results", "disputes", "media", "close"];
  if (JSON.stringify(stages) !== JSON.stringify(expected))
    problems.push(`stage allow-list is ${JSON.stringify(stages)}, expected seven stages`);
  if (stages.includes("admin")) problems.push("admin stage is grantable");

  // 8. tiebreak_version column with default v1 on league_seasons.
  if (!/alter\s+table\s+public\.league_seasons[\s\S]*?tiebreak_version\s+text\s+not\s+null\s+default\s+'v1-pts-gd-gs-h2h'/i.test(sql))
    problems.push("league_seasons.tiebreak_version (text not null default v1) missing");

  return problems;
}

describe("league Phase A M1 static guards (T009, FR-024, FR-035, FR-037)", () => {
  it("M1 passes every static rule", () => {
    expect(findProblems(M1)).toEqual([]);
  });

  it("M1 pins search_path on every SECURITY DEFINER function", () => {
    const fns = functionBlocks(M1).filter((b) => /SECURITY\s+DEFINER/i.test(b));
    expect(fns.length).toBeGreaterThanOrEqual(1);
    for (const fn of fns) expect(fn).toContain(PINNED_SEARCH_PATH);
  });

  it("M1 creates is_league_staff with EXECUTE revoked from PUBLIC and anon", () => {
    expect(M1).toMatch(/create\s+or\s+replace\s+function\s+public\.is_league_staff\s*\(\s*p_league_id\s+uuid\s*,\s*p_stage\s+text\s*\)/i);
    expect(M1).toMatch(/revoke\s+all\s+on\s+function\s+public\.is_league_staff\(uuid,\s*text\)\s+from\s+public,\s*anon,\s*authenticated/i);
    expect(M1).toMatch(/grant\s+execute\s+on\s+function\s+public\.is_league_staff\(uuid,\s*text\)\s+to\s+authenticated/i);
  });

  // Negative controls: each mutation of the real M1 must be caught by the matching rule.
  describe("negative controls (in-memory mutants, file untouched)", () => {
    it("removing lock_timeout is caught", () => {
      expect(findProblems(M1.replace(/SET lock_timeout = '8s';/, ""))).toContain("missing SET lock_timeout = '8s'");
    });

    it("a SECURITY DEFINER function without a pinned search_path is caught", () => {
      const mutant = M1.replace(/SET search_path = pg_catalog, public/g, "");
      expect(findProblems(mutant).some((p) => p.includes("lacks"))).toBe(true);
    });

    it("a USING (true) policy is caught", () => {
      const mutant = `${M1}\nCREATE POLICY "open" ON public.league_fixture_media FOR SELECT TO authenticated USING (true);`;
      expect(findProblems(mutant)).toContain("policy with USING (true)");
    });

    it("a grant to anon is caught", () => {
      const mutant = `${M1}\nGRANT SELECT ON public.league_fixture_media TO anon;`;
      expect(findProblems(mutant)).toContain("GRANT to anon or PUBLIC");
    });

    it("admin as a grantable stage is caught", () => {
      const mutant = M1.replace("'close']", "'close','admin']");
      expect(findProblems(mutant)).toContain("admin stage is grantable");
    });

    it("an ALTER POLICY on an existing policy is caught", () => {
      const mutant = `${M1}\nALTER POLICY "leagues public read approved" ON public.leagues USING (true);`;
      expect(findProblems(mutant)).toContain("ALTER POLICY (existing policy changed)");
    });

    it("TRUNCATE is caught", () => {
      expect(findProblems(`${M1}\nTRUNCATE public.league_fixture_media;`)).toContain("TRUNCATE");
    });
  });
});
