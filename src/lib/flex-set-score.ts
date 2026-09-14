/**
 * Flex match set scoring — pure rules for the result-report HUD.
 *
 * The reporting UI already captured games per set, but nothing captured the
 * TIEBREAK, so a 7-6 set lost the only number that distinguishes it (7-6 (7-5)
 * vs 7-6 (12-10)) and a deciding super tie-break could not be expressed at all.
 * These helpers are pure so the rules are testable without the route.
 *
 * Scope: the racquet family (tennis / padel), which is what `best_of_3_sets`
 * covers. Sports configured as `best_of_N_games` score straight points and pass
 * `kind: "games"`, where only the higher number wins.
 */

export type SetScore = {
  a: number;
  b: number;
  /** Tiebreak points, side A. Only meaningful when the set reached a tiebreak. */
  ta?: number;
  /** Tiebreak points, side B. */
  tb?: number;
  /** This set is a deciding super tie-break (first to 10, win by 2). */
  superTb?: boolean;
};

export type Side = "a" | "b";

/**
 * Deuce formats, as stored on `flex_matches.deuce_format` and validated by
 * reportFlexResult's sibling `proposeFlexMatch`. The raw key was being printed
 * to players ("itf"), so these are the human labels for every surface.
 */
export const DEUCE_FORMAT_LABELS: Record<string, string> = {
  itf: "ITF Standard (+2)",
  three_point: "3-Point Deuce",
  sudden_death: "Sudden Death Golden Point",
};

/** Human label for a deuce format key; echoes the key when it is unrecognised. */
export function deuceFormatLabel(key: string | null | undefined): string | null {
  const k = (key ?? "").trim();
  if (!k) return null;
  return DEUCE_FORMAT_LABELS[k] ?? k;
}

/** Does this set score need a tiebreak recorded? (7-6 / 6-6 in a standard set) */
export function needsTiebreak(s: SetScore): boolean {
  if (s.superTb) return false;
  return Math.min(s.a, s.b) === 6 && Math.max(s.a, s.b) === 7;
}

/**
 * Winner of a single set, or null when the score does not decide one.
 * A super tie-break is judged on its own numbers: first to 10, win by 2.
 */
export function setWinner(s: SetScore): Side | null {
  if (s.superTb) {
    const hi = Math.max(s.a, s.b);
    const lo = Math.min(s.a, s.b);
    if (hi < 10) return null;
    if (hi - lo < 2) return null;
    return s.a > s.b ? "a" : "b";
  }
  if (s.a === s.b) return null;
  // A 6-6 set is undecided until the tiebreak is entered; 7-6 is decided by games.
  return s.a > s.b ? "a" : "b";
}

/** Per-set validation message, or null when the set is acceptable. */
export function validateSet(s: SetScore, index: number): string | null {
  const label = `Set ${index + 1}`;
  if (s.a < 0 || s.b < 0) return `${label}: scores cannot be negative`;
  if (s.superTb) {
    const hi = Math.max(s.a, s.b);
    const lo = Math.min(s.a, s.b);
    if (hi < 10) return `${label}: a super tie-break runs to 10`;
    if (hi - lo < 2) return `${label}: a super tie-break must be won by 2`;
    return null;
  }
  if (s.a === s.b) return `${label}: a set cannot be level`;
  if (needsTiebreak(s)) {
    const ta = s.ta ?? 0;
    const tb = s.tb ?? 0;
    if (ta === 0 && tb === 0) return `${label}: enter the tiebreak points`;
    // The tiebreak must be won by whoever won the set.
    const tbWinner = ta > tb ? "a" : tb > ta ? "b" : null;
    if (tbWinner !== setWinner(s)) return `${label}: the tiebreak must match the set winner`;
    if (Math.max(ta, tb) < 7) return `${label}: a tiebreak runs to 7`;
    if (Math.max(ta, tb) - Math.min(ta, tb) < 2) return `${label}: a tiebreak must be won by 2`;
  }
  return null;
}

/**
 * Overall match winner across the reported sets, or null when the sets do not
 * decide one (level, or an undecided set in the list).
 */
export function matchWinner(sets: SetScore[]): Side | null {
  let aWon = 0;
  let bWon = 0;
  for (const s of sets) {
    const w = setWinner(s);
    if (w === "a") aWon++;
    else if (w === "b") bWon++;
  }
  if (aWon === bWon) return null;
  return aWon > bWon ? "a" : "b";
}

/**
 * First blocking problem across the whole report, or null when it is submittable.
 */
export function validateReport(sets: SetScore[]): string | null {
  if (sets.length === 0) return "Add at least one set";
  for (let i = 0; i < sets.length; i++) {
    const msg = validateSet(sets[i], i);
    if (msg) return msg;
  }
  if (!matchWinner(sets)) return "The sets are level — this match has no winner";
  return null;
}

/**
 * The winner a caller declares must be the winner its own sets produce.
 *
 * `flex_match_results` stores the score (`sets`) and the outcome
 * (`winner_side`) as independent columns, and the standings trigger tallies
 * sets from one while awarding the win from the other. A report that says
 * "side A won" while the sets say side B won is therefore not a cosmetic
 * inconsistency: the loser is credited the win and both players are awarded
 * league points off the same sets. The client derives `winner_side` from the
 * sets, but the server is the authority — this is the check that makes it so.
 *
 * Returns a human-readable problem, or null when the pair is consistent.
 */
export function validateReportedWinner(sets: SetScore[], winnerSide: Side): string | null {
  const problem = validateReport(sets);
  if (problem) return problem;
  const derived = matchWinner(sets);
  if (derived !== winnerSide) {
    return `The reported winner (side ${winnerSide.toUpperCase()}) does not match the sets (side ${derived?.toUpperCase() ?? "?"})`;
  }
  return null;
}

/** Display form of a set: "7-6 (7-5)", "10-8" for a super tie-break, else "6-3". */
export function formatSet(s: SetScore): string {
  const base = `${s.a}-${s.b}`;
  if (s.superTb) return base;
  if (needsTiebreak(s) && ((s.ta ?? 0) > 0 || (s.tb ?? 0) > 0)) {
    const loser = Math.min(s.ta ?? 0, s.tb ?? 0);
    return `${base} (${loser})`;
  }
  return base;
}
