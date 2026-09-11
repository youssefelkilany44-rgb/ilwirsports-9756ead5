/**
 * Who a Flex player represents.
 *
 * A Team League team has carried `club_id` since it shipped. The Flex ladder —
 * where the PLAYER is the competition unit — had nothing: `flex_players` was
 * season, user, division, rating, deviation, status, joined_at. So a club
 * could field ten players in a ladder and its own page could not name one.
 *
 * Two owner rules, both enforced in the database rather than in the picker:
 *   · you may only represent a club you belong to;
 *   · the badge freezes once a result is settled, because leaving the club in
 *     March must not rewrite the match you played in February.
 *
 * And NULL is a real answer. Most of a ladder is independent players, so
 * "Independent" is written out rather than left as an empty line that reads
 * like data which failed to load.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260901040000_flex_club_affiliation_and_league_formats.sql");
const fns = read("src/lib/flex-leagues.functions.ts");
const sheet = read("src/components/leagues/flex/FlexJoinSheet.tsx");
const shell = read("src/components/leagues/flex/FlexLeagueShell.tsx");
const hub = read("src/lib/admin-competitions-hub.functions.ts");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start, `${name} not found`).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("the column", () => {
  it("is nullable — Independent is a real answer, not a missing one", () => {
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS club_id uuid REFERENCES public.clubs(id)");
    expect(sql).not.toContain("club_id uuid NOT NULL");
  });

  it("survives the club being deleted rather than taking the player with it", () => {
    expect(sql).toMatch(/club_id uuid REFERENCES public\.clubs\(id\) ON DELETE SET NULL/);
  });

  it("is indexed for the club's own competition page", () => {
    expect(sql).toContain("flex_players_club_idx");
  });
});

describe("the two rules, in the database", () => {
  it("refuses a club the player does not belong to", () => {
    expect(sql).toContain("FROM public.club_members m");
    expect(sql).toContain("You can only represent a club you are a member of.");
  });

  it("freezes the badge once a result is settled", () => {
    expect(sql).toContain("The club you represent is fixed for the rest of it.");
    expect(sql).toContain("r.status IN ('confirmed','auto_confirmed')");
  });

  it("counts a doubles partner's matches too, not just the two side players", () => {
    expect(sql).toMatch(
      /m\.side_a_player_id, m\.side_b_player_id,\s+m\.partner_a_id, m\.partner_b_id/,
    );
  });

  it("lets an independent player stay independent without a membership check", () => {
    // The NULL early-return has to come before the membership lookup, or
    // nobody could ever join a ladder without belonging to a club.
    const nullReturn = sql.indexOf("IF NEW.club_id IS NULL THEN");
    const memberCheck = sql.indexOf("FROM public.club_members m");
    expect(nullReturn).toBeGreaterThan(-1);
    expect(nullReturn).toBeLessThan(memberCheck);
  });

  it("fires only when the affiliation itself is touched", () => {
    expect(sql).toContain("BEFORE INSERT OR UPDATE OF club_id ON public.flex_players");
  });
});

describe("a settled Flex result credits the player's club", () => {
  it("writes club_rankings, which until now only a tournament fixture ever did", () => {
    expect(sql).toContain(
      "INSERT INTO public.club_rankings (club_id, user_id, points, wins, losses)",
    );
  });

  it("uses the same 3-for-a-win scale as tournament_match_settle", () => {
    // Two writers disagreeing about what a point is would make the club
    // leaderboard meaningless.
    expect(sql).toContain("CASE WHEN _won THEN 3 ELSE 0 END");
  });

  it("credits only the player, not every member of their club", () => {
    // The tournament trigger loops club_members because that fixture is club
    // versus club. A Flex match is one person.
    expect(sql).not.toContain("FROM public.club_members WHERE club_id = _p.club_id");
    expect(sql).toContain("FROM public.flex_players p");
  });

  it("skips independent players rather than writing a null club row", () => {
    expect(sql).toContain("AND p.club_id IS NOT NULL");
  });

  it("fires on the transition into a settled state, so auto-confirm counts", () => {
    expect(sql).toContain(
      "WHEN (NEW.status IN ('confirmed','auto_confirmed')\n      AND OLD.status IS DISTINCT FROM NEW.status)",
    );
  });
});

describe("a league runs 11v11 or 5v5; a session still runs anything", () => {
  it("narrows the league constraint to the two formats ILWIR operates", () => {
    expect(sql).toContain("CHECK (play_format IS NULL OR play_format IN ('11v11','5v5'))");
  });

  it("names the offending rows instead of failing on a bare constraint", () => {
    expect(sql).toContain("league(s) carry a play_format outside (11v11, 5v5)");
  });

  it("leaves the session whitelist alone — real session rows carry 7v7 and 4v4", () => {
    const playFormat = read("src/lib/play-format.ts");
    expect(playFormat).toContain('Football: ["5v5", "7v7", "9v9", "11v11"]');
    expect(playFormat).toContain('Futsal: ["4v4", "5v5", "6v6"]');
  });
});

describe("the server", () => {
  it("offers only clubs the player is actually in", () => {
    const body = fnBody(fns, "listRepresentableClubs");
    expect(body).toContain('.from("club_members")');
    expect(body).toContain('.eq("user_id", userId)');
  });

  it("excludes directory hubs — you cannot represent a seeded page", () => {
    expect(fnBody(fns, "listRepresentableClubs")).toContain(
      '(c.listing_kind ?? "directory") === "community"',
    );
  });

  it("turns the trigger's refusal into a sentence before the player sees it", () => {
    expect(fns).toContain("FLEX_CLUB_NOT_MEMBER_MESSAGE");
    expect(fnBody(fns, "joinFlexDivision")).toContain("FLEX_CLUB_NOT_MEMBER_MESSAGE");
  });

  it("persists the affiliation on the join", () => {
    expect(fnBody(fns, "joinFlexDivision")).toContain("club_id: data.club_id ?? null");
  });
});

describe("the screens", () => {
  it("default the picker to Independent rather than to a club", () => {
    expect(sheet).toContain("useState<string | null>(null)");
    expect(sheet).toContain("Independent");
  });

  it("send the choice with the join", () => {
    expect(sheet).toContain("club_id: clubId");
  });

  it("say something useful to a player who is in no clubs", () => {
    expect(sheet).toContain("Independent players compete on exactly the same terms.");
  });

  it("show the affiliation on the standings table", () => {
    // Public standings use the server-side allow-list projection, which
    // carries club_name without exposing the private clubs embed.
    expect(shell).toContain("fetchPublicFlexPlayers");
    expect(shell).toContain("club_name");
    expect(shell).toContain('{r.club?.name ?? "Independent"}');
  });
});

describe("the admin hub counts a Team League dispute", () => {
  it("reads sheet_status, not only flex_matches.status", () => {
    expect(hub).toContain('count(sb, "league_fixtures", (q) => q.eq("sheet_status", "disputed"))');
    expect(hub).toContain("openSheetDisputes");
  });

  it("adds them to the same number the operator acts on", () => {
    expect(hub).toContain("(openDisputes ?? 0) + (openSheetDisputes ?? 0)");
  });

  it("lists the actual fixtures, with the captain's objection", () => {
    expect(hub).toContain("sheet_dispute_note");
    expect(hub).toContain("sheetDisputes:");
  });

  it("still reads approvals off review_status — league_seasons has no such state", () => {
    expect(hub).toContain('q.eq("review_status", "pending_review")');
    expect(hub).not.toContain("under_review");
  });
});

describe("the queue is labelled by what clicking it does", () => {
  it("reads Competition Approvals", () => {
    const registry = read("src/lib/admin-operations-registry.ts");
    expect(registry).toContain('title: "Competition Approvals"');
    expect(registry).not.toContain('title: "Competitions Queue"');
  });
});
