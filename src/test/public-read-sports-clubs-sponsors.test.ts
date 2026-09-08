import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Measured with the anon publishable key against the live REST endpoint on
 * 2026-09-07, alongside controls from the same probe and the same key:
 *
 *   sports    200, 0 rows              sessions   24 rows
 *   clubs     200, 0 rows              leagues     4 rows
 *   sponsors  200, 0 rows              venues     81 rows
 *   sessions?select=sports(name) -> sport_id set, "sports": null
 *
 * The controls are what turn "empty" into "denied": three sibling policies from
 * migration 20260526194109 still work, so the migration was applied and these
 * two policies are simply gone from production. sponsors never had one.
 *
 * These tests pin the repair's shape. Row behaviour belongs to the database;
 * what can be checked here is that the repair does not quietly become a blanket
 * re-open, and that the clubs column grant keeps up with the columns the
 * listing query actually asks for.
 */

const migration = readFileSync(
  "supabase/migrations/20260907050000_public_read_sports_clubs_sponsors.sql",
  "utf8",
);
const statements = migration
  .split("\n")
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n");
const clubsSource = readFileSync("src/lib/clubs.functions.ts", "utf8");

/** The exact projection string listClubs sends. */
function clubListColumns(): string[] {
  const match = clubsSource.match(/const CLUB_LIST_COLUMNS\s*=\s*\n?\s*"([^"]+)"/);
  expect(match, "CLUB_LIST_COLUMNS must be a plain string literal to be checkable").toBeTruthy();
  return match![1]
    .split(",")
    .map((part) => part.trim())
    // `sport:sports(id, slug, name)` is an embed on another table, not a column.
    .filter((part) => part.length > 0 && !part.includes("(") && !part.includes(")"))
    .map((part) => part.split(":")[0].trim());
}

/** The column list the migration grants to anon. */
function grantedClubColumns(): string[] {
  const block = statements.slice(
    statements.indexOf("wanted text[] := ARRAY["),
    statements.indexOf("];", statements.indexOf("wanted text[] := ARRAY[")),
  );
  return [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
}

describe("the clubs directory becomes visible without publishing moderation notes", () => {
  it("grants anon every column the listing query actually selects", () => {
    const granted = new Set(grantedClubColumns());
    for (const column of clubListColumns()) {
      expect(granted.has(column), `listClubs selects ${column}; anon cannot read it`).toBe(true);
    }
  });

  it("grants the column the listing FILTERS on, which is not in the projection", () => {
    // `.eq("suspended", false)` — PostgREST rejects a filter over a column the
    // caller has no SELECT privilege on, so a policy alone would not be enough.
    expect(clubsSource).toContain('.eq("suspended", false)');
    expect(grantedClubColumns()).toContain("suspended");
  });

  it("never grants anon the moderation trail", () => {
    const granted = grantedClubColumns();
    for (const secret of ["suspended_by", "suspended_reason", "suspended_at"]) {
      expect(granted, `${secret} would tell the public who was punished and why`).not.toContain(
        secret,
      );
    }
  });

  it("replaces the table-wide anon grant rather than adding to it", () => {
    expect(statements).toContain("REVOKE SELECT ON public.clubs FROM anon");
    // A table-wide re-grant would silently re-include the moderation columns.
    expect(statements).not.toMatch(/GRANT SELECT ON public\.clubs TO anon/);
    expect(statements).toMatch(/GRANT SELECT \(%s\) ON public\.clubs TO anon/);
  });

  it("excludes suspended clubs from the public listing at the row level too", () => {
    expect(statements).toContain("USING (is_public = true AND suspended = false)");
  });

  it("leaves signed-in club access alone", () => {
    // Narrowing `authenticated` here would break members, captains and owners
    // for no security gain: those policies work today.
    expect(statements).not.toMatch(/REVOKE[^;]*ON public\.clubs FROM[^;]*authenticated/);
    expect(statements).not.toMatch(/DROP POLICY[^;]*"clubs read"/);
  });
});

describe("sports and sponsors are re-opened as narrowly as they can be", () => {
  it("publishes the sports lookup, which has no private column", () => {
    expect(statements).toMatch(/CREATE POLICY "sports public read"[\s\S]*?FOR SELECT TO anon/);
    expect(statements).toContain("GRANT SELECT ON public.sports TO anon, authenticated");
  });

  it("publishes only ACTIVE sponsors", () => {
    expect(statements).toMatch(/CREATE POLICY "sponsors public read"[\s\S]*?USING \(active = true\)/);
    // NEGATIVE CONTROL: an unconditional sponsors policy would also pass a
    // "policy exists" check, so assert the predicate, not the presence.
    const sponsorsPolicy = statements.slice(statements.indexOf('CREATE POLICY "sponsors public read"'));
    expect(sponsorsPolicy.slice(0, 200)).not.toMatch(/USING \(true\)/);
  });

  it("grants no write path anywhere", () => {
    expect(statements).not.toMatch(/GRANT\s+(INSERT|UPDATE|DELETE|ALL)[^;]*TO anon/i);
    expect(statements).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)[^;]*TO anon/i);
  });

  it("reports the before-picture and verifies the after-picture", () => {
    // An owner-applied migration that prints nothing is a migration nobody can
    // check. Section 1 counts what exists; section 5 asserts what changed —
    // including the one that must come back FALSE.
    expect(statements).toContain("clubs_suspended_rows");
    expect(statements).toContain("anon_reads_suspension_reason");
    expect(statements).toContain("anon_can_write_clubs");
  });

  it("drops no data", () => {
    expect(statements).not.toMatch(/drop table/i);
    expect(statements).not.toMatch(/delete from/i);
    expect(statements).not.toMatch(/truncate/i);
  });
});
