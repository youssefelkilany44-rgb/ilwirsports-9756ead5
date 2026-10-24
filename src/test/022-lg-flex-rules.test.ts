/**
 * 022 / lane LG / T039 — rules conformance to `10-COMPETITION-SYSTEM.md` §5–§6.
 *
 * The source of truth is the owner's competition spec, quoted rule by rule
 * below. Each rule is checked against the code that has to honour it, read as
 * source — a mocked unit test would pass on a happy path and miss a gate that
 * was never wired.
 *
 * Where the code conforms, this test says so. Where it does not, the test does
 * NOT quietly pass and it does NOT quietly change the numbers: T039's own
 * instruction is "never silently change scoring", so a mismatch has to be on
 * the record as an OWNER question. A rule that the code breaks AND that nobody
 * has asked the owner about is a failure here, because that is exactly how a
 * scoring rule drifts for a year without anyone deciding to.
 *
 * Rules quoted from §5 (the Flex Ladder) and §6 (conduct + Quick Guide):
 *
 *   R1  divisions — "V — Veterans (50+, play among themselves only)"; "B and C
 *       count as the same level".
 *   R2  Honours — "Win = 5, super-tiebreak-loss = 3, at least 3 games earned in
 *       a lost set = 1, loss = 0".
 *   R3  cross-division — "beat a higher division = points doubled (A beats E:
 *       Win = 10); beat a lower division = halved (A beats C: Win = 2.5)".
 *   R4  match cap — "same opponent max 2x (singles) / 4x per pair (doubles)
 *       per season".
 *   R5  QR gate — "A match without complete QR attendance cannot be reported
 *       (hard rule v1)".
 *   R6  confirm window — "the opponent confirms or disputes within 48h";
 *       "Auto-confirm fires if no response in 48h (hourly cron)".
 *   R7  dispute — "A dispute routes to the organizer with both submissions
 *       side-by-side; the organizer decides".
 *   R8  playoff — "Top N per division (configurable) auto-seed a knockout
 *       playoff Tournament".
 *   R9  copy — never "Kotam"; "Honours" and "Honours Board".
 *   R10 Quick Guide — "'how to report a result', 'how scoring works' lives as
 *       tap-to-open sheets on the league page and the match page".
 *   R11 conduct — "shown as an 'I commit' gate at registration".
 *
 * Evidence class: LOCAL_TESTED. Not LIVE_DB_PROVEN.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const REPO = join(__dirname, "..", "..");
const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");
const has = (rel: string) => existsSync(join(REPO, rel));

const FLEX = () => read("src/lib/flex-leagues.functions.ts");
const HARDENING = () => read("supabase/migrations/20261005120000_prelaunch_hardening.sql");
const SHEETS = () => read("src/lib/league-sheet-confirm.functions.ts");
const GUIDE = () => read("src/components/leagues/LeagueQuickGuide.tsx");
const LEAGUE_PAGE = () => read("src/routes/leagues.$leagueId.tsx");
const MATCH_PAGE = () => read("src/routes/flexmatch.$leagueId.$matchId.tsx");
const LANE = () => read("specs/022-launch-exit-control-and-growth/lanes/lg.md");

/** A slice of a module, from one marker to the next top-level one. */
function slice(src: string, start: string, end: string): string {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a + 1);
  if (a < 0) return "";
  return src.slice(a, b < 0 ? undefined : b);
}

/** The body of a named exported server function, up to the next export. */
function fnBody(src: string, header: string): string {
  const a = src.indexOf(header);
  if (a < 0) return "";
  const next = src.indexOf("\nexport const ", a + 1);
  return src.slice(a, next < 0 ? undefined : next);
}

/**
 * A gap is only acceptable once the owner has been asked about it, and the
 * question has to name the rule. `OWNER QUESTION` followed within 800
 * characters by the subject — not a bare mention of the word somewhere
 * else in the file, which is how a silent drift gets papered over.
 */
const OWNER_QUESTIONED = (rule: string) =>
  new RegExp(`OWNER QUESTION[\\s\\S]{0,800}?${rule}`, "i");

/* ── R1 · divisions ─────────────────────────────────────────────────────── */

describe("T039 R1 divisions — V plays only V, and B and C are one level", () => {
  it("the default set is E/A/B/C/V, as the spec's Kotam set is", () => {
    const src = FLEX();
    expect(src).toContain('code: "E" | "A" | "B" | "C" | "V"');
    for (const code of ['"E"', '"A"', '"B"', '"C"', '"V"']) {
      expect(src, `DEFAULT_DIVISIONS must seed ${code}`).toContain(`code: ${code}`);
    }
  });

  it("V is marked as playing among themselves only — or the gap is on the record", () => {
    // The spec: "V — Veterans (50+, play among themselves only)". The code
    // seeds the division but never refuses a cross-division pairing with V,
    // and never checks the age. That is a real gap; it must not be silent.
    const src = FLEX();
    const guarded =
      /veterans_only|veteransOnly|division_v_only|V_PLAYS_V/.test(src) ||
      /code === "V"[\s\S]{0,600}?(throw|refuse)/.test(src);
    if (!guarded) {
      expect(LANE(), "the V-only gap needs an OWNER question").toMatch(
        OWNER_QUESTIONED("Veterans"),
      );
    }
  });

  it("B and C are treated as one level for cross-division scoring — or asked about", () => {
    // The spec: "B and C count as the same level". The code sets
    // cross_division from any division_id difference, so B v C is flagged.
    const src = FLEX();
    const modelled =
      /B_C_SAME_LEVEL|bAndCAreOneLevel|sameLevel\(/.test(src) ||
      /crossDivision[\s\S]{0,400}?(B|b).{0,40}(C|c).{0,40}same/.test(src);
    if (!modelled) {
      expect(LANE(), "the B=C level gap needs an OWNER question").toMatch(
        OWNER_QUESTIONED("B and C"),
      );
    }
  });
});

/* ── R2 · Honours 5 / 3 / 1 / 0 ─────────────────────────────────────────── */

describe("T039 R2 Honours — win 5, super-tiebreak loss 3, 3 games in a lost set 1, loss 0", () => {
  it("the points the engine awards are the ones the spec names — or the delta is asked about", () => {
    // The spec's weighting. The engine reads flex_sport_config, which seeds
    // win=3, loss=1, set_bonus=1 and has no super-tiebreak-loss or
    // games-earned concept at all. Changing those numbers is a scoring change,
    // which T039 forbids doing silently — so the test accepts the gap only
    // when the owner has been asked.
    const base = read("supabase/migrations/20260618020703_4fd10f63-9c20-4f66-8145-d29a7817e3d6.sql");
    const seedsWinFive = /"win":\s*5/.test(base);
    const hasSuperTbLoss = /super_tiebreak_loss|superTiebreakLoss/.test(FLEX());
    const hasGamesEarned = /games_earned|gamesEarned/.test(FLEX());
    if (!seedsWinFive || !hasSuperTbLoss || !hasGamesEarned) {
      expect(LANE(), "the Honours weighting delta needs an OWNER question").toMatch(
        OWNER_QUESTIONED("Honours"),
      );
    }
  });

  it("the values are read from config, never hardcoded in the awarding function", () => {
    // Whatever the numbers turn out to be, they must come from one place. A
    // second hardcoded copy is how two standings tables start disagreeing.
    const apply = read("supabase/migrations/20260618020945_d6e0672b-7c00-43a8-a011-a01fbcc1822b.sql");
    expect(apply).toContain("sport_row.scoring->'kotam'->>'win'");
    expect(apply).toContain("sport_row.scoring->'kotam'->>'loss'");
    expect(apply).toContain("sport_row.scoring->'kotam'->>'set_bonus'");
    expect(apply).not.toMatch(/pts_a\s*:=\s*5/);
  });
});

/* ── R3 · cross-division ×2 / ×0.5 ──────────────────────────────────────── */

describe("T039 R3 cross-division — beating up doubles, beating down halves", () => {
  it("the direction depends on who won, not on the pairing alone — or it is asked about", () => {
    // The spec: "beat a higher division = points doubled ... beat a lower
    // division = halved". The engine halves BOTH sides whenever the flag is
    // set, so a player who beats UP is penalised for it. That inverts the
    // rule in one direction, and it is a scoring change to correct.
    const apply = read("supabase/migrations/20260618020945_d6e0672b-7c00-43a8-a011-a01fbcc1822b.sql");
    const directional =
      /winner_side[\s\S]{0,500}?(higher|lower)/.test(apply) ||
      /division_rank|divisionRank/.test(apply);
    if (!directional) {
      expect(LANE(), "the cross-division direction needs an OWNER question").toMatch(
        OWNER_QUESTIONED("cross-division"),
      );
    }
  });

  it("the flag is set from a real division difference, and only that", () => {
    // Whatever the scoring does with it, the flag itself must mean what it
    // says. A match between two players in the same division is not cross.
    const propose = fnBody(FLEX(), "export const proposeFlexMatch");
    expect(propose).toContain("a.division_id !== b.division_id");
    expect(propose).toContain("cross_division: crossDivision,");
  });
});

/* ── R4 · same-opponent cap 2 / 4 ───────────────────────────────────────── */

describe("T039 R4 match cap — 2 singles, 4 per pair in doubles", () => {
  it("the cap is 2 for singles and 4 for doubles", () => {
    expect(HARDENING()).toContain("cap := CASE WHEN is_doubles THEN 4 ELSE 2 END");
  });

  it("the cap counts every live match, so unlimited proposals are impossible", () => {
    // F-014: counting only confirmed matches let a pair grind out an unbounded
    // number of proposals and play them later.
    const src = HARDENING();
    expect(src).toContain("fm.status <> 'void'");
    expect(src).toContain("flex anti-grinding cap reached");
  });

  it("the pair is matched in both orders, so A-v-B and B-v-A share the count", () => {
    const src = HARDENING();
    expect(src).toContain("fm.side_a_player_id = NEW.side_a_player_id AND fm.side_b_player_id = NEW.side_b_player_id");
    expect(src).toContain("fm.side_a_player_id = NEW.side_b_player_id AND fm.side_b_player_id = NEW.side_a_player_id");
  });
});

/* ── R5 · no report without full QR attendance ──────────────────────────── */

describe("T039 R5 the QR gate — no complete attendance, no report", () => {
  it("reportFlexResult refuses a match that is not attended", () => {
    const body = fnBody(FLEX(), "export const reportFlexResult");
    expect(body).toContain('throw new Error("attendance_required")');
  });

  it("reportFlexResult refuses until BOTH sides have scanned", () => {
    const body = fnBody(FLEX(), "export const reportFlexResult");
    expect(body).toContain('throw new Error("scan_required")');
    expect(body).toMatch(/side_a_scanned_at[\s\S]{0,300}side_b_scanned_at/);
  });

  it("the walkover path is gated the same way — the reporter must have scanned", () => {
    // T035: a walkover is a result like any other, so the same evidence rule
    // applies. Without this, "they never showed" becomes a free win.
    const body = fnBody(FLEX(), "export const reportFlexWalkover");
    expect(body).toContain('throw new Error("walkover_scan_required")');
  });
});

/* ── R6 · 48 h window and auto-confirm ──────────────────────────────────── */

describe("T039 R6 the 48 hour window and the auto-confirm", () => {
  it("auto-confirm uses 48 hours, not a caller-supplied number", () => {
    const body = fnBody(FLEX(), "export const autoConfirmStaleFlexResults");
    expect(body).toContain("48 * 60 * 60 * 1000");
    expect(body).not.toMatch(/older_than_hours|threshold/);
  });

  it("a result past the window is marked auto_confirmed, not confirmed", () => {
    // The distinction is the audit trail: nobody should later believe a player
    // signed off on a result they never answered.
    const body = fnBody(FLEX(), "export const autoConfirmStaleFlexResults");
    expect(body).toContain('status: "auto_confirmed"');
  });

  it("the team sheet window matches the flex one", () => {
    // Two "silence is consent" timers with different lengths is how a season
    // ends up with two defensible answers about the same fixture.
    expect(SHEETS()).toContain("SHEET_AUTO_CONFIRM_HOURS");
    expect(SHEETS()).toMatch(/48/);
  });

  it("the cron runs at least hourly, so the window is honoured in practice", () => {
    // The spec says hourly; the registered job is every 15 minutes, which is
    // finer and still correct. What would NOT be correct is a daily job.
    const cron = read("supabase/migrations/20261011150000_cron_jobs_missing_bearer.sql");
    expect(cron).toContain("flex-auto-confirm-results");
    expect(cron).toContain("*/15 * * * *");
  });
});

/* ── R7 · dispute routes to the organizer, both submissions ─────────────── */

describe("T039 R7 a dispute reaches the organizer with both versions", () => {
  it("the disputer's counter-score is stored, not discarded", () => {
    // Without the counter there is nothing to show side by side, and the
    // organizer is deciding on one version of the truth.
    const body = fnBody(FLEX(), "export const disputeFlexResult");
    expect(body).toContain("counter_sets");
    expect(body).toContain("counter_winner_side");
  });

  it("the counter must be internally consistent before it is accepted", () => {
    const body = fnBody(FLEX(), "export const disputeFlexResult");
    expect(body).toContain('throw new Error("counter_winner_side_required")');
    expect(body).toContain('throw new Error("counter_sets_required")');
  });

  it("the organizer is notified with a link to the dispute, not a generic ping", () => {
    const body = fnBody(FLEX(), "export const disputeFlexResult");
    expect(body).toContain('flexLeagueConsolePath(leagueId, "disputes")');
    expect(body).toContain('dedupeKey: `flex_match_disputed:${data.match_id}`');
  });

  it("the walkover dispute is bounded by the same 48 hour clock", () => {
    const body = fnBody(FLEX(), "export const disputeFlexResult");
    expect(body).toContain("FLEX_WALKOVER_DISPUTE_WINDOW_MS");
    expect(body).toContain('throw new Error("walkover_dispute_window_closed")');
  });
});

/* ── R8 · top-N playoff seeding ─────────────────────────────────────────── */

describe("T039 R8 the top N per division seed the playoff", () => {
  it("closeFlexSeason seeds the top N per division, with N from the season's qualifier rule", () => {
    // C3-E re-pin: N is no longer caller-configurable; it comes from qualifier_rules (default 8).
    // The behaviour pin (the top N per division seed the playoff) is kept.
    const body = fnBody(FLEX(), "export const closeFlexSeason");
    expect(body).not.toContain("top_n_per_division");
    expect(FLEX()).toContain("readSeasonPlayoffTopN(supabase, data.season_id)");
    expect(body).toContain("ordered.slice(0, topN)");
  });

  it("the default is sane and the bounds refuse nonsense", () => {
    // C3-E re-pin: the bounds moved from a caller input to the shared reader (default 8, clamp 2..64).
    const sizeRule = read("src/lib/leagues/playoff-size.ts");
    expect(sizeRule).toContain("PLAYOFF_TOP_N_DEFAULT = 8");
    expect(sizeRule).toContain("PLAYOFF_TOP_N_MIN = 2");
    expect(sizeRule).toContain("PLAYOFF_TOP_N_MAX = 64");
  });

  it("the seeded rows are marked as a league playoff", () => {
    // So a tournament created by a season close is distinguishable from one
    // an organizer built by hand.
    const body = fnBody(FLEX(), "export const closeFlexSeason");
    expect(body).toContain('origin_type: "league_playoff"');
  });
});

/* ── R9 · copy ──────────────────────────────────────────────────────────── */

describe("T039 R9 copy — Honours, never Kotam", () => {
  it("no user-facing surface says Kotam", () => {
    const surfaces = [
      "src/components/leagues/LeagueQuickGuide.tsx",
      "src/components/leagues/HonoursPodium.tsx",
      "src/components/leagues/flex/FlexLeagueShell.tsx",
      "src/routes/leagues.$leagueId.tsx",
      "src/routes/flexmatch.$leagueId.$matchId.tsx",
    ];
    for (const rel of surfaces) {
      if (!has(rel)) continue;
      expect(read(rel), `${rel} must not say Kotam`).not.toMatch(/\bKotam\b/);
    }
  });

  it("the honours vocabulary is the one the spec names", () => {
    expect(read("src/components/leagues/HonoursPodium.tsx")).toContain("Honours Board");
    expect(GUIDE()).toMatch(/Honours/);
  });
});

/* ── R10 · the Quick Guide ──────────────────────────────────────────────── */

describe("T039 R10 the Quick Guide lives on the league page and the match page", () => {
  it("both guides exist as sheets, not as prose dumped on the page", () => {
    const src = GUIDE();
    expect(src).toContain('QuickGuideTopic = "report" | "scoring"');
    // Progressive disclosure: the trigger opens a sheet; nothing renders until
    // it is tapped.
    expect(src).toContain("if (!open) return null;");
  });

  it("the league page mounts it, for flex and for team leagues", () => {
    const src = LEAGUE_PAGE();
    expect(src).toContain('import { QuickGuideButton } from "@/components/leagues/LeagueQuickGuide"');
    // Both branches: the flex early return and the team-league return.
    expect(src).toContain('<QuickGuideButton topic="report" variant="flex"');
    expect(src).toContain('<QuickGuideButton topic="report" variant="team"');
  });

  it("the match page mounts it, and tells the guide whether it is doubles", () => {
    const src = MATCH_PAGE();
    expect(src).toContain('import { QuickGuideButton } from "@/components/leagues/LeagueQuickGuide"');
    expect(src).toContain('<QuickGuideButton topic="report"');
    expect(src).toContain('<QuickGuideButton topic="scoring"');
    // Doubles is a property of the match, not of the league.
    expect(src).toContain("const isDoubles = !!(match.partner_a || match.partner_b);");
  });

  it("the guide states the hard QR rule in the spec's own terms", () => {
    // A guide that softens the rule into a suggestion teaches players to
    // ignore the gate.
    expect(GUIDE()).toContain("cannot be reported");
    expect(GUIDE()).toContain("48 hours");
  });

  it("the guide describes the right ceremony for each league format", () => {
    const src = GUIDE();
    expect(src).toContain('QuickGuideVariant = "flex" | "team"');
    expect(src).toContain("TEAM_REPORT_STEPS");
    // The team ceremony is the sheet, not the match QR.
    expect(src).toContain("Both captains sign");
    expect(src).toContain("Only a signed-off fixture counts");
  });
});

/* ── R11 · the conduct gate ─────────────────────────────────────────────── */

describe("T039 R11 the conduct gate is an 'I commit' at registration", () => {
  it("acceptance is a server-side ledger, not a device flag", () => {
    const src = FLEX();
    expect(src).toContain("accept_league_conduct");
    expect(src).not.toMatch(/localStorage\.setItem\(["']conduct/);
  });

  it("the gate is on all three entry points — free join, paid checkout, team registration", () => {
    // T031 wired it into joinFlexDivision and startFlexEntryCheckout in the
    // flex module, and into the team registration path in leagues.functions.
    // A gate on two of three entry points is a gate a player walks around.
    const flex = FLEX();
    const join = fnBody(flex, "export const joinFlexDivision");
    const checkout = fnBody(flex, "export const startFlexEntryCheckout");
    expect(join).toContain('rpc("accept_league_conduct"');
    expect(checkout).toContain('rpc("accept_league_conduct"');
    const teams = read("src/lib/leagues.functions.ts");
    expect(teams).toContain('rpc("accept_league_conduct"');
  });
});
