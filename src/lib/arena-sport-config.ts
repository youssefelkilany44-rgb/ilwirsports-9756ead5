/**
 * ILWIR Arena — per-sport engine config.
 *
 * Parallel to SPORT_META (kept slim there). One source of truth for the Arena
 * scoreboard's behaviour across all 17 ALLOWED_SPORTS. Three internal engines:
 *
 *   - clock_goal  : countdown clock + score buttons (futsal/football/basketball/...)
 *   - target_set  : no clock; sets-to-win + winBy (volleyball/badminton/tennis/...)
 *   - solo_none   : no scoreboard (running/cycling/hiking/gym)
 *
 * Used by:
 *   - src/components/sessions/host/ArenaLauncher.tsx  (engine branch / teaching card)
 *   - src/routes/sessions_.$sessionId.arena.tsx       (data-driven UI)
 *   - src/lib/session-arena.functions.ts              (finalize: which boards to feed)
 *   - src/routes/leaderboards.tsx                     (sport-scoped boards)
 */

export type ArenaEngine = "clock_goal" | "target_set" | "solo_none";

export type ArenaBoard =
  | "top_scorers"
  | "top_assists"
  | "top_run_scorers"
  | "top_wicket_takers"
  | "mvp";

export type ArenaSportConfig = {
  engine: ArenaEngine;
  /** Singular noun shown beside the +button ("Goal", "Point", "Run", "Try"). */
  scoreUnitLabel: string;
  /** Score deltas exposed as buttons; first entry is the default tap. */
  incrementOptions: number[];
  hasClock: boolean;
  clockDefaultSeconds: number | null;
  /** Points/games to win one set (or single-set match). */
  targetScore: number | null;
  /** Margin required to win the set. */
  winBy: number | null;
  /** Sets needed to win the match (best-of-X → ceil(X/2)). */
  setsToWin: number | null;
  /** Hard cap (e.g. badminton cap at 30). */
  setCap: number | null;
  /** Engine should attribute goals/points to a scorer (Pro). */
  tracksScorer: boolean;
  /** Engine should attribute assists (Pro). */
  tracksAssist: boolean;
  /** Session-local only stats (rebounds, aces). NEVER written to a global board. */
  extraStats: string[];
  /** Global leaderboards this sport's finalize step feeds. */
  feedsBoards: ArenaBoard[];
  /** false → racquet sports: Flex owns Glicko ranking; Arena only records result. */
  arenaOwnsRanking: boolean;
  /** Default rotation: winner keeps the court (team clock-sports + volleyball). */
  allowKingStay: boolean;
  /** Tennis-style 0/15/30/40/deuce display rather than raw integer. */
  tennisPoints?: boolean;
  /** Cricket: render run pad + wicket + extras + overs counter. */
  cricketControls?: boolean;
};

/* ─────────────────────────── ARENA_SPORT_CONFIG ─────────────────────────── */

export const ARENA_SPORT_CONFIG: Record<string, ArenaSportConfig> = {
  Futsal: {
    engine: "clock_goal",
    scoreUnitLabel: "Goal",
    incrementOptions: [1],
    hasClock: true,
    clockDefaultSeconds: 420,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: true,
    tracksAssist: true,
    extraStats: [],
    feedsBoards: ["top_scorers", "top_assists", "mvp"],
    arenaOwnsRanking: true,
    allowKingStay: true,
  },
  Football: {
    engine: "clock_goal",
    scoreUnitLabel: "Goal",
    incrementOptions: [1],
    hasClock: true,
    clockDefaultSeconds: 420,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: true,
    tracksAssist: true,
    extraStats: [],
    feedsBoards: ["top_scorers", "top_assists", "mvp"],
    arenaOwnsRanking: true,
    allowKingStay: true,
  },
  Basketball: {
    engine: "clock_goal",
    scoreUnitLabel: "Point",
    incrementOptions: [1, 2, 3],
    hasClock: true,
    clockDefaultSeconds: 600,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: true,
    tracksAssist: true,
    extraStats: ["rebounds", "3pt"],
    feedsBoards: ["top_scorers", "mvp"],
    arenaOwnsRanking: true,
    allowKingStay: true,
  },
  Netball: {
    engine: "clock_goal",
    scoreUnitLabel: "Goal",
    incrementOptions: [1, 2],
    hasClock: true,
    clockDefaultSeconds: 900,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: true,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: ["top_scorers", "mvp"],
    arenaOwnsRanking: true,
    allowKingStay: true,
  },
  Handball: {
    engine: "clock_goal",
    scoreUnitLabel: "Goal",
    incrementOptions: [1],
    hasClock: true,
    clockDefaultSeconds: 1500,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: true,
    tracksAssist: true,
    extraStats: [],
    feedsBoards: ["top_scorers", "top_assists", "mvp"],
    arenaOwnsRanking: true,
    allowKingStay: true,
  },
  Rugby: {
    engine: "clock_goal",
    scoreUnitLabel: "Points",
    incrementOptions: [5, 3, 2],
    hasClock: true,
    clockDefaultSeconds: 1200,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: true,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: ["top_scorers", "mvp"],
    arenaOwnsRanking: true,
    allowKingStay: true,
  },
  Volleyball: {
    engine: "target_set",
    scoreUnitLabel: "Point",
    incrementOptions: [1],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: 25,
    winBy: 2,
    setsToWin: 2,
    setCap: null,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: ["aces", "blocks"],
    feedsBoards: ["mvp"],
    arenaOwnsRanking: true,
    allowKingStay: true,
  },
  "Sepak Takraw": {
    engine: "target_set",
    scoreUnitLabel: "Point",
    incrementOptions: [1],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: 21,
    winBy: 2,
    setsToWin: 2,
    setCap: null,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: ["mvp"],
    arenaOwnsRanking: true,
    allowKingStay: true,
  },
  Cricket: {
    engine: "clock_goal",
    scoreUnitLabel: "Run",
    incrementOptions: [1, 2, 3, 4, 6],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: true,
    tracksAssist: false,
    extraStats: ["wickets", "extras"],
    feedsBoards: ["top_run_scorers", "top_wicket_takers", "mvp"],
    arenaOwnsRanking: true,
    allowKingStay: false,
    cricketControls: true,
  },
  Tennis: {
    engine: "target_set",
    scoreUnitLabel: "Point",
    incrementOptions: [1],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: 6,
    winBy: 2,
    setsToWin: 2,
    setCap: 7,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
    tennisPoints: true,
  },
  Padel: {
    engine: "target_set",
    scoreUnitLabel: "Point",
    incrementOptions: [1],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: 6,
    winBy: 2,
    setsToWin: 2,
    setCap: 7,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
    tennisPoints: true,
  },
  Badminton: {
    engine: "target_set",
    scoreUnitLabel: "Point",
    incrementOptions: [1],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: 21,
    winBy: 2,
    setsToWin: 2,
    setCap: 30,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
  },
  Pickleball: {
    engine: "target_set",
    scoreUnitLabel: "Point",
    incrementOptions: [1],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: 11,
    winBy: 2,
    setsToWin: 2,
    setCap: null,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
  },
  "Table Tennis": {
    engine: "target_set",
    scoreUnitLabel: "Point",
    incrementOptions: [1],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: 11,
    winBy: 2,
    setsToWin: 3,
    setCap: null,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
  },
  Running: {
    engine: "solo_none",
    scoreUnitLabel: "",
    incrementOptions: [],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
  },
  Cycling: {
    engine: "solo_none",
    scoreUnitLabel: "",
    incrementOptions: [],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
  },
  Hiking: {
    engine: "solo_none",
    scoreUnitLabel: "",
    incrementOptions: [],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
  },
  "Gym/Fitness": {
    engine: "solo_none",
    scoreUnitLabel: "",
    incrementOptions: [],
    hasClock: false,
    clockDefaultSeconds: null,
    targetScore: null,
    winBy: null,
    setsToWin: null,
    setCap: null,
    tracksScorer: false,
    tracksAssist: false,
    extraStats: [],
    feedsBoards: [],
    arenaOwnsRanking: false,
    allowKingStay: false,
  },
};

/** Safe fallback for unknown / unmapped sports. */
export const ARENA_DEFAULT_CONFIG: ArenaSportConfig = {
  engine: "clock_goal",
  scoreUnitLabel: "Point",
  incrementOptions: [1],
  hasClock: true,
  clockDefaultSeconds: 600,
  targetScore: null,
  winBy: null,
  setsToWin: null,
  setCap: null,
  tracksScorer: false,
  tracksAssist: false,
  extraStats: [],
  feedsBoards: ["mvp"],
  arenaOwnsRanking: true,
  allowKingStay: true,
};

const _warnedSports = new Set<string>();
export function getArenaSportConfig(sport?: string | null): ArenaSportConfig {
  if (!sport) return ARENA_DEFAULT_CONFIG;
  const cfg = ARENA_SPORT_CONFIG[sport];
  if (!cfg) {
    if (!_warnedSports.has(sport)) {
      _warnedSports.add(sport);

      console.warn(
        `[arena-sport-config] Unknown sport "${sport}" — falling back to default clock_goal engine. ` +
          `Add it to ARENA_SPORT_CONFIG in src/lib/arena-sport-config.ts to customise.`,
      );
    }
    return ARENA_DEFAULT_CONFIG;
  }
  return cfg;
}

/* ─────────────────────────── tennis point helpers ─────────────────────────── */

/** Map 0/1/2/3/4+ → tennis call ("0","15","30","40","Ad"). Pure render helper. */
export function tennisPointLabel(taps: number, otherTaps: number): string {
  // Standard scoring up to 3-3, then deuce/advantage.
  if (taps <= 2 && otherTaps <= 2) return ["0", "15", "30"][taps];
  if (taps === 3 && otherTaps <= 2) return "40";
  if (taps <= 2 && otherTaps === 3) return ["0", "15", "30"][taps];
  // 3-3 onwards: deuce / Ad.
  if (taps === otherTaps) return "40"; // deuce
  if (taps === otherTaps + 1) return "Ad";
  return "—"; // game finished; caller should advance the set
}

/**
 * Determine if a side has won the current set given (a,b) scores.
 * Honours targetScore, winBy and setCap (badminton cap-30, tennis tiebreak-7).
 */
export function setWonBy(a: number, b: number, cfg: ArenaSportConfig): "a" | "b" | null {
  const tgt = cfg.targetScore;
  const win = cfg.winBy ?? 1;
  const cap = cfg.setCap;
  if (tgt == null) return null;
  const decide = (x: number, y: number): boolean => {
    if (cap != null && x >= cap) return true;
    return x >= tgt && x - y >= win;
  };
  if (decide(a, b)) return "a";
  if (decide(b, a)) return "b";
  return null;
}
