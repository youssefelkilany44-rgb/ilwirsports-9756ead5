/**
 * Per-sport vocabulary registry for club rankings + session labels.
 * Map a sport slug (or canonical key) to the user-facing terms used in
 * the Rankings tab and elsewhere. Falls back to the generic W/L vocabulary
 * when the sport is unknown or unset.
 *
 * This is intentionally a static client-side registry — sport vocab is
 * marketing copy, not data, so it doesn't belong in the database.
 */

export type ClubSportVocab = {
  /** Plural noun for the leaderboard primary metric (e.g. "Goals", "Kilometres"). */
  metricLabel: string;
  /** Short suffix shown on per-player rows (e.g. "G", "km"). */
  metricSuffix: string;
  /** Label for the secondary stat (default "Wins"). */
  winsLabel: string;
  /** Label for the tertiary stat (default "Losses"). */
  lossesLabel: string;
  /** Hero word for the sessions list header. */
  sessionWord: string;
};

const DEFAULT_VOCAB: ClubSportVocab = {
  metricLabel: "Points",
  metricSuffix: "pts",
  winsLabel: "Wins",
  lossesLabel: "Losses",
  sessionWord: "Sessions",
};

const REGISTRY: Record<string, Partial<ClubSportVocab>> = {
  football: { metricLabel: "Goals", metricSuffix: "G", sessionWord: "Matches" },
  futsal: { metricLabel: "Goals", metricSuffix: "G", sessionWord: "Matches" },
  basketball: { metricLabel: "Points", metricSuffix: "pts", sessionWord: "Games" },
  padel: { metricLabel: "Sets won", metricSuffix: "sets", sessionWord: "Matches" },
  tennis: { metricLabel: "Sets won", metricSuffix: "sets", sessionWord: "Matches" },
  running: {
    metricLabel: "Kilometres",
    metricSuffix: "km",
    winsLabel: "PBs",
    lossesLabel: "Runs",
    sessionWord: "Runs",
  },
  cycling: {
    metricLabel: "Kilometres",
    metricSuffix: "km",
    winsLabel: "PBs",
    lossesLabel: "Rides",
    sessionWord: "Rides",
  },
  swimming: {
    metricLabel: "Metres",
    metricSuffix: "m",
    winsLabel: "PBs",
    lossesLabel: "Swims",
    sessionWord: "Swims",
  },
  cricket: { metricLabel: "Runs", metricSuffix: "r", sessionWord: "Matches" },
  volleyball: { metricLabel: "Sets won", metricSuffix: "sets", sessionWord: "Matches" },
};

export function getClubSportVocab(slug?: string | null): ClubSportVocab {
  if (!slug) return DEFAULT_VOCAB;
  const overrides = REGISTRY[slug.toLowerCase()];
  return overrides ? { ...DEFAULT_VOCAB, ...overrides } : DEFAULT_VOCAB;
}
