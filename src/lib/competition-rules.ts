/**
 * Canonical competition rules for every multi-sport surface.
 *
 * This is a product-spec matrix, not a substitute for database enforcement.
 * Server mutations and migrations still own result integrity; this module gives
 * UI, planners and tests the same explicit vocabulary without guessing a sport's
 * rules from a display label.
 */

export type CompetitionSport = "football" | "futsal" | "padel" | "tennis" | "badminton" | "pickleball" | "basketball";
export type CompetitionFormat = "11v11" | "5v5" | "6v6" | "singles" | "doubles" | "3x3";
export type RacketDeuceRule = "itf_standard" | "three_point" | "sudden_death";

export type CompetitionRule = {
  sport: CompetitionSport;
  format: CompetitionFormat;
  starters: number;
  maxBench: number;
  substitutions: "limited" | "rolling" | "not_applicable";
  periodCount: number;
  minutesPerPeriod: number;
  standings?: { win: number; draw: number; loss: number };
  accumulatedFouls?: { threshold: number; penaltyDistanceMetres: number };
  deuceRules?: readonly RacketDeuceRule[];
  superTiebreak?: { firstTo: number; winBy: number };
  targetScore?: number;
  suddenDeath?: boolean;
};

const RACKET_DEUCE_RULES = ["itf_standard", "three_point", "sudden_death"] as const;
const RACKET_SPORTS = ["padel", "tennis", "badminton", "pickleball"] as const;

const TEAM_RULES: readonly CompetitionRule[] = [
  {
    sport: "football",
    format: "11v11",
    starters: 11,
    maxBench: 7,
    substitutions: "limited",
    periodCount: 2,
    minutesPerPeriod: 45,
    standings: { win: 3, draw: 1, loss: 0 },
  },
  {
    sport: "futsal",
    format: "5v5",
    starters: 5,
    maxBench: 5,
    substitutions: "rolling",
    periodCount: 2,
    minutesPerPeriod: 20,
    accumulatedFouls: { threshold: 5, penaltyDistanceMetres: 10 },
  },
  {
    sport: "futsal",
    format: "6v6",
    starters: 6,
    maxBench: 6,
    substitutions: "rolling",
    periodCount: 2,
    minutesPerPeriod: 20,
    accumulatedFouls: { threshold: 5, penaltyDistanceMetres: 10 },
  },
  {
    sport: "basketball",
    format: "5v5",
    starters: 5,
    maxBench: 7,
    substitutions: "rolling",
    periodCount: 4,
    minutesPerPeriod: 10,
  },
  {
    sport: "basketball",
    format: "3x3",
    starters: 3,
    maxBench: 1,
    substitutions: "rolling",
    periodCount: 1,
    minutesPerPeriod: 10,
    targetScore: 21,
    suddenDeath: true,
  },
];

const RACKET_RULES: readonly CompetitionRule[] = RACKET_SPORTS.flatMap((sport) =>
  (["singles", "doubles"] as const).map((format) => ({
    sport,
    format,
    starters: format === "singles" ? 1 : 2,
    maxBench: 0,
    substitutions: "not_applicable" as const,
    periodCount: 0,
    minutesPerPeriod: 0,
    deuceRules: RACKET_DEUCE_RULES,
    superTiebreak: { firstTo: 10, winBy: 2 },
  })),
);

export const COMPETITION_RULES: readonly CompetitionRule[] = [...TEAM_RULES, ...RACKET_RULES];

/** Returns a known rule only; unknown sport/format pairs remain deliberately null. */
export function competitionRuleFor(
  sport: string | null | undefined,
  format: string | null | undefined,
): CompetitionRule | null {
  const normalizedSport = sport?.trim().toLowerCase();
  const normalizedFormat = format?.trim().toLowerCase();
  if (!normalizedSport || !normalizedFormat) return null;
  return (
    COMPETITION_RULES.find(
      (rule) => rule.sport === normalizedSport && rule.format === normalizedFormat,
    ) ?? null
  );
}

/** `itf` is the legacy match-row spelling; all new rules display it as Advantage. */
export function normalizeRacketDeuceRule(value: string | null | undefined): RacketDeuceRule | null {
  if (value === "itf" || value === "itf_standard") return "itf_standard";
  if (value === "three_point" || value === "sudden_death") return value;
  return null;
}

/** First to 10, but a tie at 10-10 continues until either side leads by two. */
export function isSuperTiebreakComplete(sideA: number, sideB: number): boolean {
  if (!Number.isInteger(sideA) || !Number.isInteger(sideB) || sideA < 0 || sideB < 0) return false;
  return Math.max(sideA, sideB) >= 10 && Math.abs(sideA - sideB) >= 2;
}
