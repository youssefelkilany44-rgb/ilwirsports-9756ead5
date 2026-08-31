/**
 * Club identity on every competition surface.
 *
 * Migration 20260901040000 gave flex_players.club_id and the badge shipped on
 * two Flex surfaces. This guards the carry to the rest: the shared component
 * and the seven call sites, with the three non-negotiable rules.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const badge = read("src/components/clubs/ClubAffiliationBadge.tsx");

const SURFACES: Array<[string, string]> = [
  ["league cards", "src/routes/leagues.index.tsx"],
  ["team league standings", "src/routes/leagues.$leagueId.tsx"],
  ["tournament cards", "src/routes/tournaments.index.tsx"],
  ["tournament bracket nodes", "src/components/tournaments/Bracket.tsx"],
  ["team HQ roster", "src/routes/leagues_.$leagueId.team.$teamId.tsx"],
  ["flex playoffs bracket", "src/components/leagues/flex/FlexPlayoffs.tsx"],
  ["public club SEO page", "src/components/seo/PublicClubPage.tsx"],
];

describe("ClubAffiliationBadge — the shared component", () => {
  it("renders the literal word Independent for club_id = null", () => {
    expect(badge).toContain('"Independent"');
  });

  it("never renders an empty span or a silent blank for the independent case", () => {
    // The exact failure mode the rule forbids: conditional rendering that
    // produces nothing when the club is absent.
    expect(badge).not.toMatch(/\{[^}]*clubName[^}]*\?\?[^}]*""/);
    expect(badge).not.toMatch(/clubName && </);
  });

  it("filters directory hubs out of club identity", () => {
    expect(badge).toContain('listing_kind');
    expect(badge).toContain('"community"');
  });
});

describe("every competition surface mounts the badge", () => {
  for (const [name, path] of SURFACES.filter(([n]) => n !== "public club SEO page")) {
    it(name, () => {
      const src = read(path);
      expect(src, `${path} does not import the badge`).toContain("ClubAffiliationBadge");
    });
  }

  it("public club SEO page carries the Competing in block: competition, season, position", () => {
    // The club's own page does not badge itself; its club-identity surface is
    // the "Competing in" block — competition name, season, current position.
    const seo = read("src/components/seo/PublicClubPage.tsx");
    expect(seo).toContain("Competing in");
    expect(seo).toContain("competingIn");
    expect(seo).toContain("season_name");
    expect(seo).toContain("position");
    const seoFn = read("src/lib/seo-public.functions.ts");
    expect(seoFn).toContain("listPublicLeagueTeams(supabaseAdmin");
    expect(seoFn).not.toContain('.from("league_teams")');
  });
});

describe("team identity comes from the RPC, never a direct league_teams read", () => {
  it("leagues.$leagueId standings read teams through listPublicLeagueTeams", () => {
    const league = read("src/routes/leagues.$leagueId.tsx");
    expect(league).toContain("listPublicLeagueTeams");
    // The standings tab must not regress to a direct read that returns zero
    // rows for anyone who is not the captain (STEP 0).
    expect(league).not.toContain('.from("league_teams")');
  });

  it("team HQ reads its team through the RPC, not a policy-gated table read", () => {
    const hq = read("src/routes/leagues_.$leagueId.team.$teamId.tsx");
    expect(hq).toContain("listPublicLeagueTeams");
    expect(hq).not.toContain('.from("league_teams")');
  });
});
