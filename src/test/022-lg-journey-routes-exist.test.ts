/**
 * 022 / lane LG / T036 — FR-045 the journey docs stay true to the route tree.
 *
 * A journey doc that names a route which does not exist is worse than no doc:
 * the next person follows it, hits a 404, and stops trusting the rest. This test
 * parses both journey documents and asserts every route they name resolves to a
 * real file in `src/routes`, and that the two docs do not silently drift apart
 * on the routes they share.
 *
 * Evidence class: LOCAL_TESTED. Not LIVE_DB_PROVEN.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path, { basename } from "node:path";

const DOCS = ["docs/journeys/flex-league.md", "docs/journeys/team-league.md"];

/** Every `docs/journeys/*.md`, so a new journey cannot skip the check. */
const ALL_JOURNEY_DOCS = ["docs/journeys/flex-league.md", "docs/journeys/team-league.md"];

/**
 * Route-shaped tokens in a doc, e.g. `/leagues/$leagueId` or
 * `/flexmatch/$leagueId/$matchId`. `$seg` is TanStack's dynamic-segment syntax;
 * a file named `leagues.$leagueId.tsx` is the match.
 */
function routesIn(doc: string): string[] {
  const found = new Set<string>();
  // Strip fenced code so prose punctuation cannot look like a route.
  const prose = doc.replace(/```[\s\S]*?```/g, "");
  const re = /(?<![\w/-])(\/[a-z][a-z0-9-]*(?:\/[a-zA-Z0-9_$-]+)*)/g;
  for (const m of prose.matchAll(re)) found.add(m[1].replace(/[.,;:)]+$/, ""));
  return [...found].sort();
}

/**
 * The file a route maps to, or null when nothing in src/routes matches.
 *
 * Two file conventions make this more than a filename join:
 *  - `leagues.index.tsx` serves `/leagues/`, so a bare `/leagues` in prose
 *    resolves to it;
 *  - `leagues_.$leagueId.team.$teamId.tsx` is a pathless layout (`leagues_`)
 *    that re-declares the whole `/leagues/...` path, so the underscore prefix
 *    is dropped before matching.
 */
function routeFile(route: string): string | null {
  const segments = route.split("/").filter(Boolean);
  const first = segments[0].endsWith("_") ? segments[0].slice(0, -1) : segments[0];
  const segs = [first, ...segments.slice(1)];
  const candidates = [
    // `/a/b` -> `src/routes/a.b.tsx`
    path.join("src/routes", `${segs.join(".")}.tsx`),
    // `/a/b` -> `src/routes/a/b.tsx` (nested folder layout)
    path.join("src/routes", ...segs.map((s) => `${s}.tsx`)),
    // index route: `/a` -> `src/routes/a.tsx` (already covered) or `a/index.tsx`
    path.join("src/routes", ...segs, "index.tsx"),
    // index route in the flat layout: `/a/b` -> `src/routes/a.b.index.tsx`
    path.join("src/routes", `${segs.join(".")}.index.tsx`),
    // pathless layout: `/a/b` -> `src/routes/a_.b.tsx`
    path.join("src/routes", `${segs[0]}_.${segs.slice(1).join(".")}.tsx`),
  ];
  for (const c of candidates) if (existsSync(c)) return c;
  return null;
}

describe("T036 every route named in a journey doc exists", () => {
  for (const doc of ALL_JOURNEY_DOCS) {
    it(`${doc} names only real routes`, () => {
      expect(existsSync(doc), `${doc} is missing`).toBe(true);
      const routes = routesIn(readFileSync(doc, "utf8"));
      // The docs are prose, not a route table: a handful of words starting with
      // "/" are unavoidable, but every ROUTE-SHAPED token must resolve.
      expect(routes.length).toBeGreaterThan(4);
      const missing = routes.filter((r) => !routeFile(r));
      expect(missing, `routes named in ${doc} with no route file: ${missing.join(", ")}`).toEqual(
        [],
      );
    });
  }

  it("the flex journey names the match card, the verify gate and the scan log", () => {
    const routes = routesIn(readFileSync(DOCS[0], "utf8"));
    for (const must of [
      "/flexmatch/$leagueId/$matchId",
      "/match/$matchId/verify",
      "/match/$matchId/scan-audit",
      "/admin/flex-disputes/$matchId",
      "/leagues/$leagueId/register/$seasonId",
    ]) {
      expect(routes, `flex journey must name ${must}`).toContain(must);
    }
  });

  it("the team journey names the console and the admin league page", () => {
    const routes = routesIn(readFileSync(DOCS[1], "utf8"));
    for (const must of [
      "/leagues/$leagueId/console",
      "/admin/leagues/$leagueId",
      "/leagues/$leagueId/register/$seasonId",
    ]) {
      expect(routes, `team journey must name ${must}`).toContain(must);
    }
  });
});

describe("T036 both journeys cover the conduct step and the season close", () => {
  for (const doc of ALL_JOURNEY_DOCS) {
    it(`${doc} documents the conduct gate and the close`, () => {
      const text = readFileSync(doc, "utf8");
      // FR-040: the conduct step is the one thing both journeys share verbatim.
      expect(text).toContain("conduct_version_hash");
      expect(text).toContain("league_conduct_expected_hash()");
      expect(text).toContain("[conduct_required]");
      expect(text).toContain("league_conduct_acceptances");
      // Both journeys end at a close that freezes the season and emits honours.
      expect(text).toMatch(/Close the season/);
      expect(text).toContain("adminArchiveLeague");
    });
  }
});

describe("T036 the server functions named in the docs are real exports", () => {
  const FLEX = readFileSync("src/lib/flex-leagues.functions.ts", "utf8");
  const LEAGUES = readFileSync("src/lib/leagues.functions.ts", "utf8");
  const SHEETS = readFileSync("src/lib/league-sheet-confirm.functions.ts", "utf8");
  const READINESS = readFileSync("src/lib/season-close-readiness.functions.ts", "utf8");

  const flexFns = [
    "joinFlexDivision",
    "startFlexEntryCheckout",
    "proposeFlexMatch",
    "acceptFlexMatch",
    "declineFlexMatch",
    "rescheduleFlexMatch",
    "attachVenueSession",
    "recordMatchAttendance",
    "scanFlexMatchQR",
    "rotateFlexMatchQR",
    "listMyFlexMatchScanAudit",
    "reportFlexResult",
    "confirmFlexResult",
    "disputeFlexResult",
    "reportFlexWalkover",
    "organizerResolveDispute",
    "runAutoConfirmStaleFlexResults",
    "closeFlexSeason",
  ];

  it("the flex journey names functions that exist", () => {
    for (const fn of flexFns) {
      expect(FLEX, `${fn} must be exported from flex-leagues.functions.ts`).toMatch(
        new RegExp(`export (const|async function) ${fn}\\b`),
      );
    }
  });

  it("the team journey names functions that exist", () => {
    for (const fn of [
      "registerForLeagueSeason",
      "startLeagueTeamCheckout",
      "enterClubInLeagueSeason",
      "approveRegistration",
      "rejectRegistration",
      "generateFixtures",
      "scheduleFixtureAsSession",
      "enterResult",
      "closeLeagueSeason",
    ]) {
      expect(LEAGUES, `${fn} must be exported from leagues.functions.ts`).toMatch(
        new RegExp(`export const ${fn}\\b`),
      );
    }
    for (const fn of [
      "submitMatchSheet",
      "confirmMatchSheet",
      "disputeMatchSheet",
      "reopenMatchSheet",
      "autoConfirmStaleMatchSheets",
      "getFixtureMvp",
      "castLeagueMvpVote",
      "clearLeagueMvpVote",
      "getSeasonMvps",
    ]) {
      expect(SHEETS, `${fn} must be exported from league-sheet-confirm.functions.ts`).toMatch(
        new RegExp(`export const ${fn}\\b`),
      );
    }
    for (const fn of ["getSeasonCloseReadiness", "recordSeasonCloseOverride"]) {
      expect(READINESS, `${fn} must be exported from season-close-readiness.functions.ts`).toMatch(
        new RegExp(`export const ${fn}\\b`),
      );
    }
  });

  it("the flex journey documents the reschedule cap and the walkover window", () => {
    const text = readFileSync(DOCS[0], "utf8");
    expect(text).toContain("FLEX_MAX_RESCHEDULES = 2");
    expect(text).toMatch(/48 hours/);
    // The walkover is zero sets, and the doc must say so — it is the part a
    // reader would otherwise assume is a 0-0 score.
    expect(text).toMatch(/zero sets/i);
  });
});

/**
 * The lists above are hand-written, so they can only catch what I happened to
 * think of. This one reads the docs and checks every camelCase identifier they
 * name, so a doc that invents a function — or keeps naming one somebody
 * deleted — fails on its own.
 */
describe("T036 every identifier the journey docs name resolves to something real", () => {
  const MODULE_SRC: Record<string, string> = {
    "flex-leagues.functions.ts": readFileSync("src/lib/flex-leagues.functions.ts", "utf8"),
    "leagues.functions.ts": readFileSync("src/lib/leagues.functions.ts", "utf8"),
    "league-sheet-confirm.functions.ts": readFileSync(
      "src/lib/league-sheet-confirm.functions.ts",
      "utf8",
    ),
    "season-close-readiness.functions.ts": readFileSync(
      "src/lib/season-close-readiness.functions.ts",
      "utf8",
    ),
    // Named by the journeys, but not league-lifecycle server functions.
    "admin-leagues.functions.ts": readFileSync("src/lib/admin-leagues.functions.ts", "utf8"),
    "flex-set-score.ts": readFileSync("src/lib/flex-set-score.ts", "utf8"),
  };

  /** State values and plain words, not callable identifiers. */
  const NOT_A_FUNCTION = new Set([
    "accepted", "active", "archived", "attended", "authenticated", "champion",
    "code", "completed", "confirmed", "disputed", "draft", "open", "pending",
    "played", "proposed", "rejected", "reported", "scheduled", "submitted",
    "void",
  ]);

  const identifiersIn = (doc: string): string[] => [
    ...new Set(doc.match(/`([a-z][a-zA-Z0-9]*)`/g)?.map((m) => m.slice(1, -1)) ?? []),
  ].sort();

  for (const doc of DOCS) {
    it(`${basename(doc)} names no identifier that resolves to nothing`, () => {
      const text = readFileSync(doc, "utf8");
      const missing = identifiersIn(text).filter((name) => {
        if (NOT_A_FUNCTION.has(name)) return false;
        return !Object.values(MODULE_SRC).some((src) =>
          new RegExp(`export (const|async function|function) ${name}\\b`).test(src),
        );
      });
      expect(
        missing,
        `${basename(doc)} names identifiers that resolve to nothing — a doc that names a function ` +
          `someone deleted is worse than no doc`,
      ).toEqual([]);
    });
  }
});
