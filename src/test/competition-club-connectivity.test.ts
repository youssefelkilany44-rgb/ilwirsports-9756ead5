/**
 * Source ratchets for the club <-> competition wiring.
 *
 * These assert PROPERTIES of the source rather than the presence of a string,
 * because the bugs they guard were all invisible to type-checking and to mocked
 * tests: a Supabase `.select()` that omits a column still compiles, still
 * passes a mocked test, and renders `undefined` on the screen.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

function read(file: string): string {
  return readFileSync(resolve(process.cwd(), file), "utf8");
}

describe("leagues list projects what it renders", () => {
  const src = read("src/routes/leagues.index.tsx");

  it("selects `format` -- the column that says which of two products a row is", () => {
    // The list mixed team seasons and flex ladders with nothing to tell them
    // apart, because the query never asked for the discriminator.
    const select = src.match(/\.select\("([^"]+)"\)/)?.[1] ?? "";
    expect(select.split(",").map((c) => c.trim())).toContain("format");
  });

  it("actually reads that column, rather than selecting it and dropping it", () => {
    expect(src).toContain("leagueTier(l.format)");
    expect(src).toContain("leagueFormatShort(l.format)");
  });
});

describe("a competition names the club that hosts it", () => {
  it("the league page fetches and links its club", () => {
    const src = read("src/routes/leagues.$leagueId.tsx");
    expect(src).toContain("club:clubs(");
    expect(src).toMatch(/to="\/clubs\/\$clubId"/);
  });

  it("the tournament page fetches and links its club", () => {
    const src = read("src/routes/tournaments.$tournamentId.tsx");
    expect(src).toContain("club:clubs(");
    expect(src).toMatch(/to="\/clubs\/\$clubId"/);
  });

  it("the club page still links out to its competitions -- the other direction", () => {
    const src =
      read("src/routes/clubs.$clubId.tsx") +
      read("src/components/clubs/detail/Competitions.tsx");
    expect(src).toMatch(/to="\/leagues\/\$leagueId"/);
    expect(src).toMatch(/to="\/tournaments\/\$tournamentId"/);
  });
});

describe("Team Leagues are reachable", () => {
  // Comments are stripped first: this asserts what a PLAYER can read, and a
  // comment explaining why the old copy was removed is not user-facing copy.
  const src = read("src/routes/compete.tsx").replace(/\/\*[\s\S]*?\*\//g, "");

  it("no longer tells players the format is not open", () => {
    expect(src).not.toContain("Team Leagues are not open yet");
    expect(src).not.toContain("still being prepared");
  });

  it("routes the Team Leagues tile somewhere", () => {
    expect(src).toMatch(/to="\/leagues"/);
  });

  it("explains the three formats without needing a tap", () => {
    // The only orientation on the hub used to live inside the locked tile.
    expect(src).toContain("Pick your format.");
  });
});

describe("every club has an identity mark", () => {
  it("no surface falls back to a shared generic icon any more", () => {
    for (const file of [
      "src/components/clubs/ClubCard.tsx",
      "src/components/clubs/detail/ClubHeader.tsx",
      "src/components/seo/PublicClubPage.tsx",
    ]) {
      expect(read(file), `${file} does not render a crest`).toContain("<ClubCrest");
    }
  });
});

describe("a public club page always has a body", () => {
  it("falls back to a generated factual summary when description is null", () => {
    const src = read("src/components/seo/PublicClubPage.tsx");
    expect(src).toContain("clubSummaryParagraph");
  });

  it("does not ship the same meta description on every hub", () => {
    const src = read("src/routes/$locale.club.$slug.tsx");
    expect(src).toContain("clubSummaryParagraph");
    // The boilerplate is still the LAST resort, not the first.
    const idx = src.indexOf("Sessions, tournaments and members.");
    expect(idx).toBeGreaterThan(src.indexOf("summary ||"));
  });
});

describe("joining a public hub does not page its seeder", () => {
  it("skips the owner/admin notification on a directory hub", () => {
    const src = read("src/lib/clubs.functions.ts");
    // Every hub's owner_id is the person who seeded all ~113 pages. Without
    // this, each stranger joining any hub pushes him "tap to welcome them".
    expect(src).toContain('.select("name, owner_id, listing_kind")');
    expect(src).toMatch(/if \(isHub\) return \{ ok: true \};/);
  });

  it("still notifies a real club's captain", () => {
    const src = read("src/lib/clubs.functions.ts");
    expect(src).toContain("club_member_joined");
  });
});

describe("the club directory is fully reachable", () => {
  const src = read("src/lib/clubs.functions.ts");

  it("does not cap the ~113 hubs below their own size", () => {
    // A shared .limit(60) made 53 hubs unreachable, and the city/sport filter
    // pills are derived from the rows that came back -- so whole cities
    // vanished with no control left that could reach them.
    expect(src).toContain('const limit = kind === "directory" ? 200 : 60;');
    expect(src).toContain(".limit(limit)");
  });

  it("keeps the migration-absent fallback off the column it is recovering from", () => {
    // CLUB_LIST_COLUMNS now contains `listing_kind`. Reusing it in the 42703
    // handler would make the fallback fail with the same 42703.
    expect(src).toContain(".select(CLUB_LIST_COLUMNS_PRE_LISTING_KIND)");
    // Check the constant's own string literal, not a window of source after it:
    // CLUB_LIST_COLUMNS sits right below and legitimately contains the column.
    const pre = src.match(/CLUB_LIST_COLUMNS_PRE_LISTING_KIND\s*=\s*\n?\s*"([^"]+)"/)?.[1] ?? "";
    expect(pre, "the fallback column list was not found").not.toBe("");
    expect(pre.split(",").map((c) => c.trim())).not.toContain("listing_kind");
  });
});
