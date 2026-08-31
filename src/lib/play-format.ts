/**
 * Play-format whitelist used by both client and server. Kept in its own
 * client-safe module so unit tests can import it without pulling in the
 * server-fn middleware chain.
 *
 * Until `leagues.play_format` (migration 20260901020000) this file was a label
 * whitelist and nothing else: the app could say "11v11" on a card and had no
 * idea that meant eleven starters. The team sheet therefore accepted any
 * number of names, and a captain could submit eight players for an
 * eleven-a-side fixture with nothing said. The specs below are what turns the
 * label into a rule the squad sheet can hold a captain to.
 */
export const PLAY_FORMATS_BY_SPORT: Record<string, readonly string[]> = {
  Football: ["5v5", "7v7", "9v9", "11v11"],
  Futsal: ["4v4", "5v5", "6v6"],
};

export function sanitizePlayFormat(
  sportName: string | null | undefined,
  value: string | null | undefined,
): string | null {
  if (!value) return null;
  const allowed = sportName ? PLAY_FORMATS_BY_SPORT[sportName] : undefined;
  if (!allowed) return null;
  return allowed.includes(value) ? value : null;
}

export type PlayFormatSpec = {
  format: string;
  /** Players on the pitch per side. Read off the label, so exact by definition. */
  starters: number;
  /** Most substitutes a team sheet may name. */
  maxBench: number;
  /**
   * Length of one half in minutes, or null when ILWIR has not fixed one for
   * this format. Null is shown as "half length not set" — inventing a number
   * here would read as a recorded rule.
   */
  halfMinutes: number | null;
  /** Fewest players a squad must name to fulfil a fixture. */
  minSquad: number;
};

/**
 * Where each number comes from:
 *
 *   starters     — parsed from the label. `11v11` is eleven a side; there is
 *                  nothing to decide.
 *   maxBench     — 11v11 is 7, the owner's specification. Every smaller format
 *                  ILWIR runs uses rolling substitutions, so the practical cap
 *                  is a full second set: `maxBench = starters`. That is a rule,
 *                  not a number picked out of the air.
 *   halfMinutes  — 45 for 11v11 (owner). 20 for all three Futsal formats (FIFA
 *                  Futsal Laws of the Game, Law 7: two equal periods of 20
 *                  minutes). Small-sided Football has no single governing
 *                  length and ILWIR has not set one, so it stays null rather
 *                  than being guessed.
 */
const HALF_MINUTES: Record<string, number | null> = {
  "11v11": 45,
  "9v9": null,
  "7v7": null,
  "5v5": null, // Football 5v5; Futsal 5v5 is resolved by sport below.
  "6v6": 20,
  "4v4": 20,
};

const FUTSAL_HALF_MINUTES = 20;

function startersFromFormat(format: string): number | null {
  const m = /^(\d+)v\1$/.exec(format);
  return m ? Number(m[1]) : null;
}

/**
 * The rules behind a format label, or null when the label is not one this
 * sport plays. Callers must handle null: a Padel league has no squad shape and
 * must not be handed an invented one.
 */
export function playFormatSpec(
  sportName: string | null | undefined,
  value: string | null | undefined,
): PlayFormatSpec | null {
  const format = sanitizePlayFormat(sportName, value);
  if (!format) return null;
  const starters = startersFromFormat(format);
  if (starters === null) return null;

  const halfMinutes =
    sportName === "Futsal" ? FUTSAL_HALF_MINUTES : (HALF_MINUTES[format] ?? null);

  return {
    format,
    starters,
    maxBench: format === "11v11" ? 7 : starters,
    halfMinutes,
    minSquad: starters,
  };
}

/** "11 starters · up to 7 subs · 45-minute halves" — the line under a team sheet. */
export function playFormatSummary(spec: PlayFormatSpec): string {
  const parts = [
    `${spec.starters} starters`,
    `up to ${spec.maxBench} sub${spec.maxBench === 1 ? "" : "s"}`,
  ];
  parts.push(
    spec.halfMinutes === null
      ? "half length not set"
      : `${spec.halfMinutes}-minute halves`,
  );
  return parts.join(" · ");
}

/**
 * What is wrong with this team sheet, in the words a captain would use.
 *
 * Advisory, not a refusal: a team that turns up with nine players still plays
 * the fixture, and refusing to save the sheet would only mean the sheet does
 * not match who actually played. The captain is told; the organizer decides.
 */
export function squadSizeWarnings(
  spec: PlayFormatSpec | null,
  counts: { starters: number; bench: number },
): string[] {
  if (!spec) return [];
  const out: string[] = [];
  if (counts.starters > spec.starters) {
    out.push(
      `${counts.starters} starters named — ${spec.format} allows ${spec.starters} on the pitch.`,
    );
  } else if (counts.starters > 0 && counts.starters < spec.starters) {
    out.push(`${counts.starters} of ${spec.starters} starters named.`);
  }
  if (counts.bench > spec.maxBench) {
    out.push(`${counts.bench} on the bench — ${spec.format} allows ${spec.maxBench}.`);
  }
  return out;
}

/**
 * Whether a season roster is deep enough to field this format at all.
 * Separate from the matchday sheet: a roster is the season-long squad, and a
 * roster below the format's minimum can never name a legal starting XI.
 */
export function rosterDepthWarning(
  spec: PlayFormatSpec | null,
  rosterSize: number,
): string | null {
  if (!spec) return null;
  if (rosterSize >= spec.minSquad) return null;
  return `${rosterSize} of ${spec.minSquad} players registered — a ${spec.format} team needs ${spec.minSquad} to field a side.`;
}
