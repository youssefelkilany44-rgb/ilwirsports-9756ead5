/**
 * roster-rules.ts — per-sport roster size constraints (FR-050).
 *
 * Pure function, no I/O, safe in server fns and client code.
 * The team wizard step 6 (T130) validates roster size against these
 * rules before the wizard can advance. The same rules are enforced
 * server-side by registerForLeagueSeason before a team is accepted.
 *
 * Naming: "min" is the minimum roster to field a match; "max" is the
 * maximum roster the league accepts (includes subs). A team below min
 * cannot play; a team above max has too many players for the format.
 */

export type RosterRule = {
  /** Sport display name */
  sport: string;
  /** Minimum players to field a match */
  min: number;
  /** Maximum roster size (including subs) */
  max: number;
  /** Short description, e.g. "11v11 + 5 subs" */
  label: string;
};

const RULES: Record<string, RosterRule> = {
  football: { sport: "Football", min: 11, max: 23, label: "11v11 + up to 12 subs" },
  futsal: { sport: "Futsal", min: 5, max: 14, label: "5v5 + up to 9 subs" },
  basketball: { sport: "Basketball", min: 5, max: 15, label: "5v5 + up to 10 subs" },
  volleyball: { sport: "Volleyball", min: 6, max: 14, label: "6v6 + up to 8 subs" },
  badminton: { sport: "Badminton", min: 2, max: 6, label: "Doubles pair + up to 4 subs" },
  tennis: { sport: "Tennis", min: 2, max: 6, label: "Doubles pair + up to 4 subs" },
  padel: { sport: "Padel", min: 2, max: 6, label: "Doubles pair + up to 4 subs" },
  pickleball: { sport: "Pickleball", min: 2, max: 6, label: "Doubles pair + up to 4 subs" },
  cricket: { sport: "Cricket", min: 11, max: 16, label: "11v11 + up to 5 subs" },
  rugby: { sport: "Rugby", min: 15, max: 23, label: "15v15 + up to 8 subs" },
  netball: { sport: "Netball", min: 7, max: 12, label: "7v7 + up to 5 subs" },
};

/** Fallback for sports with no specific rule. */
const DEFAULT_RULE: RosterRule = {
  sport: "General",
  min: 2,
  max: 30,
  label: "2–30 players",
};

/**
 * Returns the roster constraints for a sport slug.
 * Falls back to a permissive default so no sport is blocked.
 */
export function rosterRule(sportSlug: string | null | undefined): RosterRule {
  if (!sportSlug) return DEFAULT_RULE;
  const key = sportSlug.toLowerCase();
  if (RULES[key]) return RULES[key];
  // Fuzzy: check if slug contains a known sport
  for (const [k, rule] of Object.entries(RULES)) {
    if (key.includes(k)) return rule;
  }
  return DEFAULT_RULE;
}

/**
 * Validates a roster size against the sport's rules.
 * Returns null when valid, or an error string when invalid.
 */
export function validateRosterSize(
  sportSlug: string | null | undefined,
  playerCount: number,
): string | null {
  const rule = rosterRule(sportSlug);
  if (playerCount < rule.min) {
    return `${rule.sport} requires at least ${rule.min} players (${rule.label})`;
  }
  if (playerCount > rule.max) {
    return `${rule.sport} allows at most ${rule.max} players (${rule.label})`;
  }
  return null;
}
