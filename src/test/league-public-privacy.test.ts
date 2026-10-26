/**
 * Spec 024 T018 (FR-034, FR-035). Constitution Principle III.
 * Public league and team reads must not carry contact, date-of-birth, payment or
 * private profile fields. Source-level: every public .select() string and the
 * public team projection type are checked.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

// Substring match: a field such as contact_email must not slip past a word boundary.
const FORBIDDEN =
  /(email|phone|contact|birth|dob|address|payment|bank|iban|nric|passport|private)/i;

const PUBLIC_SOURCES = ["src/routes/leagues.$leagueId.tsx"];

function selectStrings(src: string): string[] {
  // Inline `.select("…")` literals and named select constants (`const X_SELECT = "…"`).
  const inline = [...src.matchAll(/\.select\(\s*(["'`])([\s\S]*?)\1/g)].map((m) => m[2]);
  const named = [...src.matchAll(/const\s+\w*SELECT\w*\s*=\s*"([^"]*)"/g)].map((m) => m[1]);
  return [...inline, ...named];
}

describe("public league projection (T018)", () => {
  for (const file of PUBLIC_SOURCES) {
    it(`${file} selects no contact, DOB, payment or private profile field`, () => {
      const selects = selectStrings(read(file));
      expect(selects.length).toBeGreaterThan(0);
      for (const s of selects) expect(s).not.toMatch(FORBIDDEN);
    });
  }

  it("public team reads go through the sanctioned SECURITY DEFINER RPC only", () => {
    const src = read("src/lib/public-league-teams.ts");
    expect(src).toMatch(/rpc\(\s*"list_public_league_teams"/);
    expect(src).not.toMatch(/\.from\(\s*"(profiles|league_teams)"\s*\)/);
  });

  it("the public team row type carries no private fields", () => {
    const src = read("src/lib/public-league-teams.ts");
    const rowType = src.match(/export type PublicLeagueTeamRow = \{([\s\S]*?)\};/);
    expect(rowType).not.toBeNull();
    expect(rowType![1]).not.toMatch(FORBIDDEN);
  });

  it("the match-detail name lookup reads display_name and avatar only", () => {
    const src = read("src/routes/leagues.$leagueId.tsx");
    const profileSelects = [...src.matchAll(/from\("profiles"\)\s*\.select\(\s*"([^"]*)"/g)].map(
      (m) => m[1],
    );
    for (const s of profileSelects) expect(s).toMatch(/^id, display_name(, avatar_url)?$/);
  });
});
