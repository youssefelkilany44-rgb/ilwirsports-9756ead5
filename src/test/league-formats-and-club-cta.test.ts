/**
 * A league runs 11v11 or 5v5. A pickup session still runs anything.
 *
 * `PLAY_FORMATS_BY_SPORT` is the SESSION whitelist and real session rows carry
 * 7v7, 9v9, 4v4 and 6v6, so it must never shrink. A league is the surface with
 * rosters, squad locks, standings and a playoff, and the owner scoped those to
 * the two formats ILWIR actually operates. Two lists, on purpose — and the
 * league one has to agree with the CHECK constraint in 20260901040000, or the
 * creation form offers a value the database rejects.
 *
 * Also the club CTA ladder, which is a state machine with one rule that
 * outranks the rest: a public directory hub can never present a paid door.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LEAGUE_PLAY_FORMATS,
  PLAY_FORMATS_BY_SPORT,
  leagueFormatsForSport,
  sanitizeLeaguePlayFormat,
} from "@/lib/play-format";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260901040000_flex_club_affiliation_and_league_formats.sql");
const page =
  read("src/routes/clubs.$clubId.tsx") +
  "\n" +
  read("src/components/clubs/detail/ClubPrimaryAction.tsx");
const leagues = read("src/lib/leagues.functions.ts");
const createEngine = read("src/lib/leagues/lifecycle-create.server.ts");

describe("two lists, deliberately different", () => {
  it("a league offers one format per sport", () => {
    expect(LEAGUE_PLAY_FORMATS).toEqual({ Football: ["11v11"], Futsal: ["5v5"] });
  });

  it("a session still offers every format it ever did", () => {
    expect(PLAY_FORMATS_BY_SPORT.Football).toEqual(["5v5", "7v7", "9v9", "11v11"]);
    expect(PLAY_FORMATS_BY_SPORT.Futsal).toEqual(["4v4", "5v5", "6v6"]);
  });

  it("every league format is one the database will accept", () => {
    // Offering a format the CHECK rejects is a form that cannot submit.
    for (const f of Object.values(LEAGUE_PLAY_FORMATS).flat()) {
      expect(sql).toContain(`'${f}'`);
    }
    expect(sql).toContain("play_format IN ('11v11','5v5')");
  });

  it("the league list is a subset of what the sport plays", () => {
    for (const [sport, formats] of Object.entries(LEAGUE_PLAY_FORMATS)) {
      for (const f of formats) expect(PLAY_FORMATS_BY_SPORT[sport]).toContain(f);
    }
  });
});

describe("sanitizeLeaguePlayFormat", () => {
  it("resolves a sport to its one league format", () => {
    expect(sanitizeLeaguePlayFormat("Football")).toBe("11v11");
    expect(sanitizeLeaguePlayFormat("Futsal")).toBe("5v5");
  });

  it("is case-insensitive — the form writes 'futsal', the rows carry 'Football'", () => {
    expect(sanitizeLeaguePlayFormat("futsal")).toBe("5v5");
    expect(sanitizeLeaguePlayFormat("FOOTBALL")).toBe("11v11");
    expect(leagueFormatsForSport("football")).toEqual(["11v11"]);
  });

  it("returns null for a sport that runs no team league", () => {
    for (const s of ["Padel", "Tennis", "Badminton", "Basketball", null, undefined, ""]) {
      expect(sanitizeLeaguePlayFormat(s as any)).toBeNull();
    }
  });

  it("refuses a format that sport does not run in a league", () => {
    // 7v7 is a real session format and not a league one. Silently correcting
    // it to 11v11 would record a shape nobody chose.
    expect(sanitizeLeaguePlayFormat("Football", "7v7")).toBeNull();
    expect(sanitizeLeaguePlayFormat("Futsal", "6v6")).toBeNull();
    expect(sanitizeLeaguePlayFormat("Football", "11v11")).toBe("11v11");
  });
});

describe("league creation records the format", () => {
  it("stamps it from the sport rather than leaving the column empty", () => {
    // Creation moved behind the lifecycle engine so the row and its audit share
    // one transaction; the sport→format rule moved with it and is still the
    // only source of the value.
    expect(leagues).toContain("playFormat: defaultTeamLeaguePlayFormat(data.sport)");
    expect(createEngine).toContain("return sanitizeLeaguePlayFormat(sport);");
  });

  it("keeps null for a sport with no squad shape", () => {
    // The team sheet reads null as "say nothing about size", which is what a
    // Padel league needs.
    expect(sanitizeLeaguePlayFormat("Padel")).toBeNull();
  });
});

describe("the club CTA ladder", () => {
  it("says recruiting closed, not just closed", () => {
    expect(page).toContain('"Recruiting closed"');
  });

  it("offers every state the model has", () => {
    for (const label of ["Recruiting closed", "Requested", "View membership", "Request to join", "Join free"]) {
      expect(page).toContain(label);
    }
  });

  it("puts closed and pending above every join door", () => {
    expect(page).toContain("isClosed");
    expect(page).toContain("isPending");
  });

  it("never lets a directory hub present a paid door", () => {
    expect(page).toContain("const hasPaidPlans = !isHub && (data.plans ?? []).length > 0;");
  });

  it("keeps the paid block below the club's own story", () => {
    // Identity, sessions and crew are tabs that come first; plans live in the
    // last tab. A price must not be the first thing a visitor reads.
    const plansTab = page.indexOf('tab === "About"');
    for (const earlier of ['tab === "Overview"', 'tab === "Crew"', 'tab === "Sessions"']) {
      expect(page.indexOf(earlier)).toBeLessThan(plansTab);
    }
  });
});
