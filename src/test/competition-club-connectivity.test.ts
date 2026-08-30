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
    const src = read("src/routes/clubs.$clubId.tsx");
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
      "src/routes/clubs.$clubId.tsx",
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
