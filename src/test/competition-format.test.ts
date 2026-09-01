/**
 * The rule: a database enum value never reaches a member's screen.
 *
 * `clubs.$clubId.tsx` rendered `{l.format ?? "league"}`, so the Competitions tab
 * of a club showed "flex_singles · active" — the one place a non-admin meets a
 * league, printing a raw column value. The same vocabulary also existed as
 * three separate inline copies (admin table badge, tournament detail, tournament
 * index), free to drift.
 *
 * The last test is the ratchet: it scans the source of every surface that
 * renders a competition format and fails if any of them interpolates the raw
 * field again, rather than asserting on one string that a future edit could
 * satisfy while reintroducing the bug elsewhere.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  LEAGUE_FORMATS,
  TOURNAMENT_FORMATS,
  isLeagueFormat,
  leagueTier,
  leagueTierLabel,
  leagueFormatLabel,
  leagueFormatShort,
  leagueTierBlurb,
  tournamentFormatLabel,
} from "@/lib/competition-format";

describe("leagueTier", () => {
  it("classifies both flex variants as the flex product", () => {
    expect(leagueTier("flex_singles")).toBe("flex");
    expect(leagueTier("flex_doubles")).toBe("flex");
  });

  it("classifies a team season as the team product", () => {
    expect(leagueTier("team")).toBe("team");
  });

  it("treats null, undefined and unknown formats as team, the schema default", () => {
    expect(leagueTier(null)).toBe("team");
    expect(leagueTier(undefined)).toBe("team");
    expect(leagueTier("some_future_format")).toBe("team");
  });
});

describe("isLeagueFormat", () => {
  it("accepts exactly the three known formats", () => {
    for (const f of LEAGUE_FORMATS) expect(isLeagueFormat(f)).toBe(true);
  });

  it("rejects anything else, including non-strings", () => {
    expect(isLeagueFormat("flex")).toBe(false);
    expect(isLeagueFormat("")).toBe(false);
    expect(isLeagueFormat(null)).toBe(false);
    expect(isLeagueFormat(undefined)).toBe(false);
    expect(isLeagueFormat(3)).toBe(false);
  });
});

describe("labels", () => {
  it("names each league format for a member", () => {
    expect(leagueFormatLabel("flex_singles")).toBe("Flex Singles");
    expect(leagueFormatLabel("flex_doubles")).toBe("Flex Doubles");
    expect(leagueFormatLabel("team")).toBe("Team League");
  });

  it("keeps the compact admin-table vocabulary", () => {
    expect(leagueFormatShort("flex_singles")).toBe("Singles");
    expect(leagueFormatShort("flex_doubles")).toBe("Doubles");
    expect(leagueFormatShort("team")).toBe("Team");
  });

  it("names the tier rather than the variant", () => {
    expect(leagueTierLabel("flex_singles")).toBe("Flex League");
    expect(leagueTierLabel("flex_doubles")).toBe("Flex League");
    expect(leagueTierLabel("team")).toBe("Team League");
  });

  it("names both tournament formats", () => {
    expect(tournamentFormatLabel("single_elim")).toBe("Single Elimination");
    expect(tournamentFormatLabel("round_robin")).toBe("Round Robin");
  });

  it("explains what the member is committing to, differently per tier", () => {
    expect(leagueTierBlurb("flex_singles")).toMatch(/your own schedule/i);
    expect(leagueTierBlurb("team")).toMatch(/fixed roster/i);
    expect(leagueTierBlurb("flex_singles")).not.toBe(leagueTierBlurb("team"));
  });
});

describe("no label ever leaks a raw enum value", () => {
  const raw = [...LEAGUE_FORMATS, ...TOURNAMENT_FORMATS];

  it("returns a human label for every known format", () => {
    for (const f of LEAGUE_FORMATS) {
      expect(raw).not.toContain(leagueFormatLabel(f));
      expect(raw).not.toContain(leagueFormatShort(f));
      expect(raw).not.toContain(leagueTierLabel(f));
    }
    for (const f of TOURNAMENT_FORMATS) {
      expect(raw).not.toContain(tournamentFormatLabel(f));
    }
  });

  it("degrades to a neutral word instead of echoing an unknown value", () => {
    expect(leagueFormatLabel("wildly_new_format")).toBe("League");
    expect(leagueFormatShort("wildly_new_format")).toBe("League");
    expect(tournamentFormatLabel("swiss")).toBe("Tournament");
    expect(leagueFormatLabel(null)).toBe("League");
    expect(tournamentFormatLabel(null)).toBe("Tournament");
  });
});

describe("ratchet: every competition surface goes through this module", () => {
  const surfaces = [
    "src/components/clubs/detail/Competitions.tsx",
    "src/routes/admin.leagues.index.tsx",
    "src/routes/admin.leagues.$leagueId.tsx",
    "src/routes/tournaments.index.tsx",
    "src/routes/tournaments.$tournamentId.tsx",
  ];

  it.each(surfaces)("%s imports the shared vocabulary", (file) => {
    const src = readFileSync(resolve(process.cwd(), file), "utf8");
    expect(src).toMatch(/from "@\/lib\/competition-format"/);
  });

  it.each(surfaces)("%s does not print a format field straight into JSX", (file) => {
    const src = readFileSync(resolve(process.cwd(), file), "utf8");
    // `{l.format}` / `{L.format}` as element text — the exact shape that put
    // "flex_singles" on the club page. The leading `[^=]` keeps this off
    // `format={l.format}`, which is a pass-through to a component that labels
    // it, not a value on its way to the screen.
    expect(src).not.toMatch(/[^=]\{\s*\w+\.format\s*(\?\?[^}]*)?\}/);
  });

  it.each(surfaces)("%s does not re-declare a label this module owns", (file) => {
    const src = readFileSync(resolve(process.cwd(), file), "utf8");
    // Branching on `format` is legitimate — which tab opens, which colour a
    // badge takes. What must not recur is a second copy of the WORDS, which is
    // how the three duplicate vocabularies drifted apart. Own the literals here
    // and drift becomes impossible.
    for (const label of [
      "Single Elimination",
      "Round Robin",
      "Flex Singles",
      "Flex Doubles",
      "Flex League",
    ]) {
      expect(src).not.toContain(label);
    }
  });
});
